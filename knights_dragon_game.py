#!/usr/bin/env python3
"""Knights vs Dragon: a strategy game against an AI that thinks with Minimax / Alpha-Beta Pruning.

Run:  python3 knights_dragon_game.py        (needs: pip install pygame)

Rules (8x8 enchanted forest; pieces move only along the diagonal forest paths)
  Dragon  - 1 piece, moves first, one step diagonally in any direction. Wins by reaching the castle (top row).
  Knights - 4 pieces, one step diagonally forward only (away from the castle). Win by trapping the dragon.
  A side that cannot move on its turn loses. Knights only advance, so every game ends.

Controls
  Click a piece, then a highlighted square    move
  N new game   U undo   H hint   + / - search depth   P pause (AI vs AI)   Esc quit
"""
import math
import threading
import time
from collections import deque

import pygame

# ----------------------------------------------------------------------------- game rules
N = 8
KNIGHTS, DRAGON = 1, 2
SIDE_NAME = {KNIGHTS: 'Knights', DRAGON: 'Dragon'}
WIN_SCORE = 100_000
INF = math.inf
FILES = 'abcdefgh'


def row_of(i):
    return i // N


def col_of(i):
    return i % N


def is_path(i):
    return (row_of(i) + col_of(i)) % 2 == 1


def square(i):
    return f'{FILES[col_of(i)]}{N - row_of(i)}'


def move_label(m):
    return f'{square(m[0])}-{square(m[1])}'


def _steps(deltas):
    table = []
    for i in range(N * N):
        r, c = row_of(i), col_of(i)
        table.append([(r + dr) * N + c + dc for dr, dc in deltas if 0 <= r + dr < N and 0 <= c + dc < N])
    return table


KNIGHT_STEPS = _steps([(1, -1), (1, 1)])
DRAGON_STEPS = _steps([(-1, -1), (-1, 1), (1, -1), (1, 1)])


def raw_moves(knights, dragon, to_move):
    if to_move == KNIGHTS:
        return [(k, t) for k in knights for t in KNIGHT_STEPS[k] if t != dragon and t not in knights]
    return [(dragon, t) for t in DRAGON_STEPS[dragon] if t not in knights]


class State:
    __slots__ = ('knights', 'dragon', 'to_move', 'last', 'moves', 'winner')

    def __init__(self, knights, dragon, to_move, last=None):
        self.knights, self.dragon, self.to_move, self.last = tuple(knights), dragon, to_move, last
        self.moves = raw_moves(self.knights, dragon, to_move)
        self.winner = 0
        if row_of(dragon) == 0:
            self.winner = DRAGON                                   # the dragon reached the castle
        elif not self.moves:
            self.winner = KNIGHTS if to_move == DRAGON else DRAGON  # side to move is stuck
        if self.winner:
            self.moves = []

    @classmethod
    def start(cls):
        return cls((1, 3, 5, 7), 7 * N + 4, DRAGON)

    def play(self, m):
        frm, to = m
        if self.to_move == KNIGHTS:
            knights = sorted(to if k == frm else k for k in self.knights)
            return State(knights, self.dragon, DRAGON, m)
        return State(self.knights, to, KNIGHTS, m)

    def is_terminal(self):
        return self.winner != 0


# ----------------------------------------------------------------------------- evaluation functions
def dragon_mobility(s):
    return sum(1 for t in DRAGON_STEPS[s.dragon] if t not in s.knights)


def escape_distance(s):
    """Shortest number of dragon moves to the castle if the knights stood still (-1 = sealed off)."""
    dist = {s.dragon: 0}
    queue = deque([s.dragon])
    while queue:
        cur = queue.popleft()
        if row_of(cur) == 0:
            return dist[cur]
        for t in DRAGON_STEPS[cur]:
            if t not in dist and t not in s.knights:
                dist[t] = dist[cur] + 1
                queue.append(t)
    return -1


def e1_distance(s):
    return 10 * row_of(s.dragon)


def e2_mobility(s):
    return e1_distance(s) + 15 * (4 - dragon_mobility(s))


def e3_escape(s):
    d = escape_distance(s)
    rows = [row_of(k) for k in s.knights]
    return e2_mobility(s) + (300 if d < 0 else 8 * d) - 5 * (max(rows) - min(rows))


EVALS = {'E1': e1_distance, 'E2': e2_mobility, 'E3': e3_escape}


def evaluate(s, depth_left, ev):
    if s.winner == KNIGHTS:
        return WIN_SCORE + depth_left
    if s.winner == DRAGON:
        return -WIN_SCORE - depth_left
    return ev(s)


def fmt(v):
    if v is None:
        return ''
    if abs(v) >= WIN_SCORE // 2:
        return '+WIN' if v > 0 else '-WIN'
    return f'{v:+d}' if v else '0'


# ----------------------------------------------------------------------------- search
class Stats:
    def __init__(self):
        self.nodes = self.leaves = self.cutoffs = 0
        self.seconds = 0.0


def order_moves(s, moves):
    """Knights move their rearmost knight first (towards the dragon's file); the dragon tries upward moves first."""
    if s.to_move == KNIGHTS:
        dc = col_of(s.dragon)
        return sorted(moves, key=lambda m: (row_of(m[0]), abs(col_of(m[1]) - dc)))
    return sorted(moves, key=lambda m: row_of(m[1]))


def minimax(s, depth, ev, st):
    st.nodes += 1
    if depth == 0 or s.is_terminal():
        st.leaves += 1
        return evaluate(s, depth, ev), None
    maximizing = s.to_move == KNIGHTS
    best_v, best_m = (-INF if maximizing else INF), None
    for m in order_moves(s, s.moves):  # order never changes Minimax's work, only which tied move it picks
        v, _ = minimax(s.play(m), depth - 1, ev, st)
        if (v > best_v) if maximizing else (v < best_v):
            best_v, best_m = v, m
    return best_v, best_m


def alphabeta(s, depth, alpha, beta, ev, st, ordered=False):
    st.nodes += 1
    if depth == 0 or s.is_terminal():
        st.leaves += 1
        return evaluate(s, depth, ev), None
    maximizing = s.to_move == KNIGHTS
    moves = order_moves(s, s.moves) if ordered else s.moves
    best_v, best_m = (-INF if maximizing else INF), None
    for i, m in enumerate(moves):
        v, _ = alphabeta(s.play(m), depth - 1, alpha, beta, ev, st, ordered)
        if (v > best_v) if maximizing else (v < best_v):
            best_v, best_m = v, m
        if maximizing:
            alpha = max(alpha, best_v)
        else:
            beta = min(beta, best_v)
        if alpha >= beta:
            if i < len(moves) - 1:
                st.cutoffs += 1
            break
    return best_v, best_m


def run_search(s, algo, depth, ev):
    st = Stats()
    t0 = time.perf_counter()
    if algo == 'minimax':
        v, m = minimax(s, depth, ev, st)
    else:
        v, m = alphabeta(s, depth, -INF, INF, ev, st, ordered=(algo == 'ordered'))
    st.seconds = time.perf_counter() - t0
    return v, m, st


def record_tree(s, depth, ev, prune=True, ordered=False, full_depth=None):
    """Search the first `depth` levels and return the tree (with pruned branches) for drawing.

    Leaves are scored by searching the remaining `full_depth - depth` plies, so the root value
    matches the real decision."""
    extra = (full_depth or depth) - depth

    def score_leaf(st, d):
        if d > 0 or st.is_terminal() or extra == 0:
            return evaluate(st, d + extra, ev)
        return alphabeta(st, extra, -INF, INF, ev, Stats(), True)[0]

    def stub(st, d, move):
        leaf = d == 0 or st.is_terminal()
        return {'move': move, 'max': st.to_move == KNIGHTS, 'value': None, 'pruned': True, 'best': None,
                'leaf': leaf, 'children': [] if leaf else [stub(st.play(m), d - 1, m) for m in st.moves]}

    def rec(st, d, alpha, beta, move):
        node = {'move': move, 'max': st.to_move == KNIGHTS, 'value': None, 'children': [], 'pruned': False,
                'best': None, 'leaf': d == 0 or st.is_terminal()}
        if node['leaf']:
            node['value'] = score_leaf(st, d)
            return node
        maximizing = node['max']
        moves = order_moves(st, st.moves) if ordered else st.moves
        best = -INF if maximizing else INF
        for i, m in enumerate(moves):
            child = rec(st.play(m), d - 1, alpha, beta, m)
            node['children'].append(child)
            if (child['value'] > best) if maximizing else (child['value'] < best):
                best, node['best'] = child['value'], child
            if maximizing:
                alpha = max(alpha, best)
            else:
                beta = min(beta, best)
            if prune and alpha >= beta:
                node['children'] += [stub(st.play(m2), d - 1, m2) for m2 in moves[i + 1:]]
                break
        node['value'] = best
        return node

    return rec(s, depth, -INF, INF, None)


ALGO_NAMES = {'minimax': 'Minimax', 'alphabeta': 'Alpha-Beta', 'ordered': 'AB + ordering'}


def think(s, algo, depth, eval_name):
    """Everything the AI panel shows about one decision."""
    ev = EVALS[eval_name]
    runs = {name: run_search(s, name, depth, ev) for name in ALGO_NAMES}
    v, m, st = runs[algo]
    scores = [(mv, alphabeta(s.play(mv), depth - 1, -INF, INF, ev, Stats(), True)[0]) for mv in s.moves]
    tree = record_tree(s, min(2, depth), ev, prune=(algo != 'minimax'), ordered=(algo == 'ordered'),
                       full_depth=depth)
    return {'move': m, 'value': v, 'stats': st, 'algo': algo, 'depth': depth, 'eval': eval_name,
            'player': s.to_move, 'runs': runs, 'scores': scores, 'tree': tree}


# ----------------------------------------------------------------------------- user interface
W, H = 1240, 800
CELL = 72
BX, BY = 36, 118
PX = 660
FPS = 60

BG = (16, 22, 30)
PANEL = (27, 36, 48)
FOREST = (28, 74, 46)
FOREST_DARK = (20, 56, 34)
TREE_A = (46, 120, 66)
TREE_B = (64, 150, 84)
TRUNK = (96, 66, 40)
PATH = (150, 118, 78)
PATH_LIGHT = (166, 134, 92)
STONE = (120, 124, 134)
STONE_DARK = (84, 88, 98)
CAVE = (44, 30, 30)
WHITE = (236, 240, 248)
GREY = (140, 150, 166)
DIM = (80, 92, 108)
GREEN = (60, 200, 110)
GOLD = (255, 200, 70)
BLUE = (76, 155, 232)
ORANGE = (242, 142, 91)
RED = (225, 70, 50)
BTN = (46, 60, 80)
BTN_HOVER = (64, 82, 110)


def font(size, bold=False):
    return pygame.font.SysFont('dejavusans,liberationsans,arial', size, bold=bold)


def text(surf, s, f, color, pos, anchor='topleft'):
    img = f.render(s, True, color)
    rect = img.get_rect(**{anchor: pos})
    surf.blit(img, rect)
    return rect


def dashed_line(surf, color, a, b, width=1, dash=6):
    length = math.dist(a, b)
    if length == 0:
        return
    dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    for i in range(0, int(length), dash * 2):
        j = min(i + dash, length)
        pygame.draw.line(surf, color, (a[0] + dx * i, a[1] + dy * i), (a[0] + dx * j, a[1] + dy * j), width)


def arrow(surf, color, a, b, width=5):
    pygame.draw.line(surf, color, a, b, width)
    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    tip = [b, (b[0] - 16 * math.cos(ang - 0.45), b[1] - 16 * math.sin(ang - 0.45)),
           (b[0] - 16 * math.cos(ang + 0.45), b[1] - 16 * math.sin(ang + 0.45))]
    pygame.draw.polygon(surf, color, tip)


def cell_center(i):
    return BX + col_of(i) * CELL + CELL // 2, BY + row_of(i) * CELL + CELL // 2


class Button:
    def __init__(self, rect, label, on_click, selected=lambda: False, enabled=lambda: True):
        self.rect = pygame.Rect(rect)
        self.label, self.on_click, self.selected, self.enabled = label, on_click, selected, enabled

    def draw(self, surf, f, mouse):
        en = self.enabled()
        if self.selected():
            bg = BLUE
        elif en and self.rect.collidepoint(mouse):
            bg = BTN_HOVER
        else:
            bg = BTN
        pygame.draw.rect(surf, bg, self.rect, border_radius=8)
        pygame.draw.rect(surf, (96, 112, 140), self.rect, 1, border_radius=8)
        text(surf, self.label, f, WHITE if en else DIM, self.rect.center, 'center')


class App:
    def __init__(self):
        pygame.init()
        self.screen = pygame.display.set_mode((W, H))
        pygame.display.set_caption('Knights vs Dragon - Minimax and Alpha-Beta Pruning')
        self.clock = pygame.time.Clock()
        self.f_title = font(28, True)
        self.f_big = font(40, True)
        self.f_md = font(18)
        self.f_mdb = font(18, True)
        self.f_sm = font(15)
        self.f_smb = font(15, True)
        self.f_xs = font(12)
        self.f_glyph = font(36)

        self.mode = 'human'
        self.algo = 'ordered'
        self.depth = 5
        self.eval_name = 'E3'
        self.human = KNIGHTS
        self.score = {'you': 0, 'ai': 0, KNIGHTS: 0, DRAGON: 0}
        self.game_id = 0
        self.background = self._make_background()
        self.buttons = self._make_buttons()
        self.new_game()

    # ------------------------------------------------------------------ setup
    def _make_background(self):
        surf = pygame.Surface((W, H))
        surf.fill(BG)
        bw = N * CELL
        pygame.draw.rect(surf, STONE_DARK, (BX - 8, BY - 46, bw + 16, 42), border_radius=6)
        for k in range(0, bw + 16, 32):
            pygame.draw.rect(surf, STONE, (BX - 8 + k, BY - 58, 20, 16))
        text(surf, 'CASTLE  -  the dragon wants to reach it', self.f_smb if hasattr(self, 'f_smb') else font(15, True),
             WHITE, (BX + bw // 2, BY - 25), 'center')
        pygame.draw.rect(surf, CAVE, (BX - 8, BY + bw + 4, bw + 16, 32), border_radius=6)
        text(surf, "DRAGON'S CAVE", font(13, True), (210, 150, 130), (BX + bw // 2, BY + bw + 20), 'center')
        for i in range(N * N):
            x, y = BX + col_of(i) * CELL, BY + row_of(i) * CELL
            if is_path(i):
                color = STONE if row_of(i) == 0 else (PATH if (i // 3) % 2 else PATH_LIGHT)
                pygame.draw.rect(surf, color, (x, y, CELL, CELL))
            else:
                pygame.draw.rect(surf, FOREST if (i // 5) % 2 else FOREST_DARK, (x, y, CELL, CELL))
                cx = x + CELL // 2
                pygame.draw.rect(surf, TRUNK, (cx - 4, y + CELL - 20, 8, 12))
                pygame.draw.polygon(surf, TREE_A, [(cx, y + 14), (cx - 20, y + CELL - 18), (cx + 20, y + CELL - 18)])
                pygame.draw.polygon(surf, TREE_B, [(cx, y + 6), (cx - 14, y + 34), (cx + 14, y + 34)])
        for k in range(N + 1):
            text(surf, FILES[k] if k < N else '', font(11), GREY, (BX + k * CELL + CELL // 2, BY + bw + 40), 'midtop')
        for r in range(N):
            text(surf, str(N - r), font(11), GREY, (BX - 14, BY + r * CELL + CELL // 2), 'center')
        return surf

    def _make_buttons(self):
        x0, h = PX + 90, 34
        b = []

        def set_attr(name, value, restart=False):
            def f():
                setattr(self, name, value)
                if restart:
                    self.new_game()
            return f

        b.append(Button((x0, 48, 120, h), 'You vs AI', set_attr('mode', 'human', True), lambda: self.mode == 'human'))
        b.append(Button((x0 + 128, 48, 120, h), 'AI vs AI', set_attr('mode', 'aivai', True), lambda: self.mode == 'aivai'))
        b.append(Button((x0 + 300, 48, 140, h), 'New game (N)', self.new_game))
        human_mode = lambda: self.mode == 'human'
        for i, key in enumerate(ALGO_NAMES):
            b.append(Button((x0 + i * 148, 90, 140, h), ALGO_NAMES[key], set_attr('algo', key),
                            lambda k=key: self.algo == k and self.mode == 'human', human_mode))
        b.append(Button((x0, 132, 34, h), '-', lambda: self.change_depth(-1)))
        b.append(Button((x0 + 86, 132, 34, h), '+', lambda: self.change_depth(+1)))
        for i, name in enumerate(EVALS):
            b.append(Button((x0 + 230 + i * 62, 132, 54, h), name, set_attr('eval_name', name),
                            lambda n=name: self.eval_name == n))
        b.append(Button((x0, 174, 120, h), 'Knights', set_attr('human', KNIGHTS, True),
                        lambda: self.human == KNIGHTS and self.mode == 'human', human_mode))
        b.append(Button((x0 + 128, 174, 120, h), 'Dragon', set_attr('human', DRAGON, True),
                        lambda: self.human == DRAGON and self.mode == 'human', human_mode))
        b.append(Button((x0 + 300, 174, 80, h), 'Undo', self.undo, enabled=human_mode))
        b.append(Button((x0 + 388, 174, 80, h), 'Hint', self.hint, enabled=human_mode))
        return b

    def new_game(self):
        self.game_id += 1
        self.state = State.start()
        self.history = [self.state]
        self.anim = None
        self.thinking = False
        self.ai_result = None
        self.last_ai = None
        self.hint_move = None
        self.selected = None
        self.over = False
        self.paused = False
        self.next_ai_at = pygame.time.get_ticks() + 600

    def change_depth(self, d):
        self.depth = max(1, min(7, self.depth + d))

    # ------------------------------------------------------------------ game flow
    def ai_turn(self):
        return self.mode == 'aivai' or self.state.to_move != self.human

    def can_human_move(self):
        return (self.mode == 'human' and not self.over and not self.anim and not self.thinking
                and self.state.to_move == self.human)

    def start_move(self, m):
        self.hint_move = None
        self.selected = None
        piece = KNIGHTS if self.state.to_move == KNIGHTS else DRAGON
        self.anim = {'move': m, 'piece': piece, 't0': pygame.time.get_ticks(), 'dur': 300,
                     'next': self.state.play(m)}

    def finish_move(self):
        self.state = self.anim['next']
        self.history.append(self.state)
        self.anim = None
        if self.state.is_terminal():
            self.over = True
            w = self.state.winner
            if self.mode == 'human':
                self.score['you' if w == self.human else 'ai'] += 1
            else:
                self.score[w] += 1
        else:
            self.next_ai_at = pygame.time.get_ticks() + (600 if self.mode == 'aivai' else 150)
            if self.can_human_move() and self.human == DRAGON:
                self.selected = self.state.dragon

    def start_ai(self):
        if self.mode == 'aivai':
            algo = 'minimax' if self.state.to_move == DRAGON else 'ordered'
        else:
            algo = self.algo
        self.thinking = True
        gid, s, depth, ev = self.game_id, self.state, self.depth, self.eval_name

        def worker():
            self.ai_result = (gid, think(s, algo, depth, ev))
        threading.Thread(target=worker, daemon=True).start()

    def undo(self):
        if self.mode != 'human' or self.thinking or self.anim or len(self.history) <= 1:
            return
        self.history.pop()
        while len(self.history) > 1 and self.history[-1].to_move != self.human:
            self.history.pop()
        self.state = self.history[-1]
        self.over, self.hint_move = False, None
        self.selected = self.state.dragon if self.human == DRAGON else None
        self.next_ai_at = pygame.time.get_ticks() + 300

    def hint(self):
        if not self.can_human_move():
            return
        _, m, _ = run_search(self.state, 'ordered', self.depth, EVALS[self.eval_name])
        self.hint_move = m

    def update(self):
        now = pygame.time.get_ticks()
        if self.anim and now - self.anim['t0'] >= self.anim['dur']:
            self.finish_move()
        if self.thinking and self.ai_result:
            gid, res = self.ai_result
            self.ai_result = None
            self.thinking = False
            if gid == self.game_id:
                self.last_ai = res
                self.start_move(res['move'])
        if (not self.over and not self.anim and not self.thinking and self.ai_turn()
                and not self.paused and now >= self.next_ai_at):
            self.start_ai()
        if self.can_human_move() and self.human == DRAGON:
            self.selected = self.state.dragon

    # ------------------------------------------------------------------ input
    def square_at(self, pos):
        x, y = pos
        if BX <= x < BX + N * CELL and BY <= y < BY + N * CELL:
            return ((y - BY) // CELL) * N + (x - BX) // CELL
        return None

    def targets(self):
        if self.selected is None:
            return []
        return [m for m in self.state.moves if m[0] == self.selected]

    def click_board(self, sq):
        if sq is None or not self.can_human_move():
            return
        for m in self.targets():
            if m[1] == sq:
                self.start_move(m)
                return
        if any(m[0] == sq for m in self.state.moves):
            self.selected = sq
        elif self.human == KNIGHTS:
            self.selected = None

    def handle(self, event):
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            for b in self.buttons:
                if b.rect.collidepoint(event.pos) and b.enabled():
                    b.on_click()
                    return
            self.click_board(self.square_at(event.pos))
        elif event.type == pygame.KEYDOWN:
            k = event.key
            if k == pygame.K_n:
                self.new_game()
            elif k == pygame.K_u:
                self.undo()
            elif k == pygame.K_h:
                self.hint()
            elif k in (pygame.K_PLUS, pygame.K_EQUALS, pygame.K_KP_PLUS):
                self.change_depth(+1)
            elif k in (pygame.K_MINUS, pygame.K_KP_MINUS):
                self.change_depth(-1)
            elif k == pygame.K_p and self.mode == 'aivai':
                self.paused = not self.paused

    # ------------------------------------------------------------------ drawing
    def draw_knight(self, center, scale=1.0):
        r = int(26 * scale)
        pygame.draw.circle(self.screen, (40, 50, 80), (center[0] + 2, center[1] + 3), r)
        pygame.draw.circle(self.screen, (205, 212, 225), center, r)
        pygame.draw.circle(self.screen, BLUE, center, r, 3)
        text(self.screen, '♞', self.f_glyph, (36, 44, 66), (center[0], center[1] + 1), 'center')

    def draw_dragon(self, center, scale=1.0):
        x, y = center
        s = scale
        wing = (150, 30, 30)
        pygame.draw.polygon(self.screen, wing, [(x - 8 * s, y - 4 * s), (x - 34 * s, y - 20 * s), (x - 26 * s, y + 4 * s), (x - 32 * s, y + 14 * s), (x - 10 * s, y + 8 * s)])
        pygame.draw.polygon(self.screen, wing, [(x + 8 * s, y - 4 * s), (x + 34 * s, y - 20 * s), (x + 26 * s, y + 4 * s), (x + 32 * s, y + 14 * s), (x + 10 * s, y + 8 * s)])
        pygame.draw.circle(self.screen, (220, 70, 40), center, int(21 * s))
        pygame.draw.polygon(self.screen, (250, 220, 150), [(x - 12 * s, y - 15 * s), (x - 7 * s, y - 30 * s), (x - 3 * s, y - 17 * s)])
        pygame.draw.polygon(self.screen, (250, 220, 150), [(x + 12 * s, y - 15 * s), (x + 7 * s, y - 30 * s), (x + 3 * s, y - 17 * s)])
        for ex in (-8, 8):
            pygame.draw.circle(self.screen, GOLD, (x + ex * s, y - 4 * s), int(4 * s))
            pygame.draw.circle(self.screen, (20, 20, 20), (x + ex * s, y - 4 * s), max(1, int(2 * s)))
        pygame.draw.arc(self.screen, (90, 20, 10), (x - 9 * s, y + 1 * s, 18 * s, 12 * s), math.pi * 1.1, math.pi * 1.9, 2)

    def piece_positions(self):
        """Screen positions of all pieces, with the moving one interpolated."""
        s = self.state
        knights = {k: cell_center(k) for k in s.knights}
        dragon = cell_center(s.dragon)
        moving = None
        if self.anim:
            frm, to = self.anim['move']
            p = min(1.0, (pygame.time.get_ticks() - self.anim['t0']) / self.anim['dur'])
            e = 1 - (1 - p) ** 3
            a, b = cell_center(frm), cell_center(to)
            pos = (a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e - math.sin(math.pi * p) * 14)
            moving = (self.anim['piece'], pos)
            if self.anim['piece'] == KNIGHTS:
                knights.pop(frm, None)
            else:
                dragon = None
        return knights, dragon, moving

    def draw_board(self, mouse):
        s = self.screen
        text(s, 'Knights vs Dragon', self.f_title, WHITE, (BX - 6, 4))
        text(s, self.status(), self.f_md, GREEN if self.over else GREY, (BX - 6, 37))
        if self.thinking:
            t = pygame.time.get_ticks() / 150
            for i in range(8):
                a = t + i * math.pi / 4
                pygame.draw.circle(s, (min(255, 80 + i * 22),) * 3,
                                   (BX + 560 + 10 * math.cos(a), 56 + 10 * math.sin(a)), 2 + i // 3)

        if self.state.last and not self.anim:
            a, b = cell_center(self.state.last[0]), cell_center(self.state.last[1])
            pygame.draw.line(s, (230, 230, 210), a, b, 2)
            pygame.draw.circle(s, (230, 230, 210), a, 5)
        if self.hint_move:
            arrow(s, GREEN, cell_center(self.hint_move[0]), cell_center(self.hint_move[1]), 6)

        if self.can_human_move():
            movable = {m[0] for m in self.state.moves}
            for p in movable:
                pygame.draw.circle(s, (255, 230, 150), cell_center(p), 32, 2)
        if self.selected is not None:
            pygame.draw.circle(s, GOLD, cell_center(self.selected), 33, 4)

        knights, dragon, moving = self.piece_positions()
        for c in knights.values():
            self.draw_knight(c)
        if dragon:
            self.draw_dragon(dragon)
        if moving:
            (self.draw_knight if moving[0] == KNIGHTS else self.draw_dragon)(moving[1], 1.12)

        hover = self.square_at(mouse)
        for m in self.targets():
            c = cell_center(m[1])
            pygame.draw.circle(s, GOLD, c, 13 if hover == m[1] else 9)
            pygame.draw.circle(s, (120, 80, 10), c, 13 if hover == m[1] else 9, 2)

        if self.mode == 'human':
            score = f"You {self.score['you']}    AI {self.score['ai']}"
        else:
            score = f"Knights (Alpha-Beta) {self.score[KNIGHTS]}    Dragon (Minimax) {self.score[DRAGON]}"
        text(s, score, self.f_mdb, WHITE, (BX - 6, H - 50))
        text(s, 'Click a piece, then a gold dot | N new | U undo | H hint | +/- depth | P pause | Esc quit',
             self.f_xs, DIM, (BX - 6, H - 24))

        if self.over:
            cy = BY + N * CELL // 2
            overlay = pygame.Surface((N * CELL + 16, 130), pygame.SRCALPHA)
            overlay.fill((10, 12, 18, 215))
            s.blit(overlay, (BX - 8, cy - 65))
            text(s, self.result_text(), self.f_big, WHITE, (BX + N * CELL // 2, cy - 22), 'center')
            text(s, self.reason_text(), self.f_md, GOLD, (BX + N * CELL // 2, cy + 18), 'center')
            text(s, 'Press N or click "New game" to play again', self.f_sm, GREY, (BX + N * CELL // 2, cy + 46), 'center')

    def reason_text(self):
        return 'The dragon is trapped!' if self.state.winner == KNIGHTS else (
            'The dragon reached the castle!' if row_of(self.state.dragon) == 0 else 'The knights are stuck!')

    def result_text(self):
        w = self.state.winner
        if self.mode == 'human':
            return 'You win!' if w == self.human else 'AI wins!'
        return f'{SIDE_NAME[w]} win!' if w == KNIGHTS else 'Dragon wins!'

    def status(self):
        if self.over:
            return 'Game over'
        if self.anim:
            return ''
        side = SIDE_NAME[self.state.to_move]
        if self.thinking:
            algo = ('Minimax' if self.state.to_move == DRAGON else 'AB + ordering') if self.mode == 'aivai' else ALGO_NAMES[self.algo]
            return f'AI ({side}) is thinking with {algo}, depth {self.depth}...'
        if self.mode == 'aivai':
            return 'Paused - press P to continue' if self.paused else 'AI vs AI: Dragon (Minimax) vs Knights (Alpha-Beta)'
        if self.human == KNIGHTS:
            return 'Your turn - click a knight, then a gold dot'
        return 'Your turn - click a gold dot to fly the dragon'

    def draw_settings(self, mouse):
        s = self.screen
        pygame.draw.rect(s, PANEL, (PX - 10, 8, W - PX, 214), border_radius=12)
        text(s, 'Settings', self.f_mdb, WHITE, (PX + 4, 16))
        for label, y in [('Mode', 48), ('AI uses', 90), ('Depth', 132), ('You play', 174)]:
            text(s, label, self.f_sm, GREY, (PX + 4, y + 8))
        text(s, str(self.depth), self.f_mdb, WHITE, (PX + 90 + 60, 132 + 17), 'center')
        text(s, 'Evaluation', self.f_sm, GREY, (PX + 90 + 140, 140))
        for b in self.buttons:
            b.draw(s, self.f_sm, mouse)

    def draw_stats(self):
        s = self.screen
        top = 232
        pygame.draw.rect(s, PANEL, (PX - 10, top, W - PX, 248), border_radius=12)
        text(s, 'How the AI decided', self.f_mdb, WHITE, (PX + 4, top + 8))
        a = self.last_ai
        if not a:
            text(s, "The AI's reasoning appears here after its first move.", self.f_sm, GREY, (PX + 4, top + 44))
            return
        sign = 1 if a['player'] == KNIGHTS else -1
        st = a['stats']
        text(s, f"AI ({SIDE_NAME[a['player']]}) moved {move_label(a['move'])} using {ALGO_NAMES[a['algo']]}, "
                f"depth {a['depth']}, {a['eval']}", self.f_sm, WHITE, (PX + 4, top + 36))
        text(s, f"Value for AI: {fmt(sign * a['value'])}    Nodes: {st.nodes:,}    "
                f"Cut-offs: {st.cutoffs:,}    Time: {st.seconds * 1000:.1f} ms", self.f_sm, GREY, (PX + 4, top + 58))
        runs = a['runs']
        max_nodes = max(r[2].nodes for r in runs.values())
        colors = {'minimax': GREY, 'alphabeta': BLUE, 'ordered': GREEN}
        for i, (name, (v, m, rs)) in enumerate(runs.items()):
            y = top + 86 + i * 26
            chosen = name == a['algo']
            text(s, ALGO_NAMES[name] + (' <' if chosen else ''), self.f_smb if chosen else self.f_sm,
                 WHITE if chosen else GREY, (PX + 4, y))
            w = max(2, int(240 * rs.nodes / max_nodes))
            pygame.draw.rect(s, colors[name], (PX + 150, y + 2, w, 16), border_radius=4)
            text(s, f'{rs.nodes:,} nodes  {rs.seconds * 1000:.0f} ms  {move_label(m)}', self.f_xs, WHITE,
                 (PX + 158 + w, y + 2))
        mm, ab = runs['minimax'][2].nodes, runs['alphabeta'][2].nodes
        same = len({r[0] for r in runs.values()}) == 1
        text(s, f"Alpha-Beta: {100 * (1 - ab / mm):.0f}% fewer nodes than Minimax.  Same result: {'YES' if same else 'NO'}",
             self.f_smb, GREEN if same else RED, (PX + 4, top + 166))
        text(s, 'Value of each move for the AI:', self.f_xs, GREY, (PX + 4, top + 192))
        chips = sorted(a['scores'], key=lambda mv: -sign * mv[1])
        x, y = PX + 4, top + 210
        for mv, v in chips:
            label = f'{move_label(mv)} {fmt(sign * v)}'
            w = self.f_xs.size(label)[0] + 14
            if x + w > W - 20:
                x, y = PX + 4, y + 22
                if y > top + 232:
                    break
            pygame.draw.rect(s, (40, 110, 70) if mv == a['move'] else BTN, (x, y, w, 19), border_radius=6)
            text(s, label, self.f_xs, WHITE, (x + 7, y + 3))
            x += w + 6

    def draw_tree(self, mouse):
        s = self.screen
        top = 490
        pygame.draw.rect(s, PANEL, (PX - 10, top, W - PX, H - top - 8), border_radius=12)
        text(s, 'Game tree (first 2 levels, Knights = MAX)', self.f_mdb, WHITE, (PX + 4, top + 8))
        tree = self.last_ai and self.last_ai['tree']
        if not tree:
            text(s, 'Appears after the AI moves.', self.f_sm, GREY, (PX + 4, top + 44))
            return
        lx, ly = PX + 4, top + 36
        pygame.draw.polygon(s, BLUE, [(lx + 7, ly), (lx, ly + 12), (lx + 14, ly + 12)])
        text(s, 'MAX (Knights)', self.f_xs, GREY, (lx + 18, ly))
        pygame.draw.polygon(s, ORANGE, [(lx + 117, ly + 12), (lx + 110, ly), (lx + 124, ly)])
        text(s, 'MIN (Dragon)', self.f_xs, GREY, (lx + 128, ly))
        dashed_line(s, GREY, (lx + 220, ly + 6), (lx + 250, ly + 6))
        text(s, 'pruned', self.f_xs, GREY, (lx + 255, ly))
        pygame.draw.line(s, RED, (lx + 305, ly), (lx + 315, ly + 10), 3)
        pygame.draw.line(s, RED, (lx + 315, ly), (lx + 305, ly + 10), 3)
        text(s, 'cut-off', self.f_xs, GREY, (lx + 320, ly))
        pygame.draw.line(s, GREEN, (lx + 372, ly + 6), (lx + 402, ly + 6), 4)
        text(s, 'chosen', self.f_xs, GREY, (lx + 407, ly))
        text(s, 'hover a leaf', self.f_xs, DIM, (lx + 460, ly))

        leaves = []

        def collect(n):
            if n['children']:
                for c in n['children']:
                    collect(c)
            else:
                leaves.append(n)
        collect(tree)
        width = W - PX - 40
        step = min(60, width / max(1, len(leaves)))
        x_start = PX + 10 + (width - step * (len(leaves) - 1)) / 2
        levels = [top + 82, top + 180, top + 268]
        pos, counter = {}, [0]

        def place(n, d):
            if n['children']:
                xs = [place(c, d + 1) for c in n['children']]
                x = (xs[0] + xs[-1]) / 2
            else:
                x = x_start + counter[0] * step
                counter[0] += 1
            pos[id(n)] = (x, levels[d])
            return x
        place(tree, 0)

        best_ids, n = set(), tree
        while n:
            best_ids.add(id(n))
            n = n['best']

        def edges(n):
            for c in n['children']:
                a, b = pos[id(n)], pos[id(c)]
                if c['pruned']:
                    dashed_line(s, DIM, a, b)
                    if not n['pruned']:
                        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                        pygame.draw.line(s, RED, (mx - 5, my - 5), (mx + 5, my + 5), 3)
                        pygame.draw.line(s, RED, (mx + 5, my - 5), (mx - 5, my + 5), 3)
                elif id(c) in best_ids and id(n) in best_ids:
                    pygame.draw.line(s, GREEN, a, b, 4)
                else:
                    pygame.draw.line(s, (170, 178, 196), a, b, 1)
                edges(c)
        edges(tree)

        hover = None

        def nodes(n, d, path=()):
            nonlocal hover
            x, y = pos[id(n)]
            if n['move'] is not None:
                path = path + (move_label(n['move']),)
            if n['leaf'] and d > 0:
                r = 5
                color = DIM if n['pruned'] else (GREEN if id(n) in best_ids else WHITE)
                pygame.draw.rect(s, color, (x - r, y - r, 2 * r, 2 * r), 1 if n['pruned'] else 0)
                if math.dist(mouse, (x, y)) < 9:
                    hover = (n, path)
            else:
                size = 15 if d == 0 else 12
                color = DIM if n['pruned'] else (BLUE if n['max'] else ORANGE)
                if n['max']:
                    pts = [(x, y - size), (x - size, y + size * 0.8), (x + size, y + size * 0.8)]
                else:
                    pts = [(x, y + size), (x - size, y - size * 0.8), (x + size, y - size * 0.8)]
                pygame.draw.polygon(s, color, pts)
                if id(n) in best_ids:
                    pygame.draw.polygon(s, GREEN, pts, 3)
                if n['move'] is not None:
                    text(s, move_label(n['move']), self.f_xs, GREY, (x, y - size - 2), 'midbottom')
                if n['value'] is not None:
                    text(s, fmt(n['value']), self.f_smb, WHITE, (x, y + size + 4), 'midtop')
            for c in n['children']:
                nodes(c, d + 1, path)
        nodes(tree, 0)

        if hover:
            leaf, path = hover
            label = ' then '.join(path) + ': ' + (
                'pruned (never evaluated)' if leaf['pruned'] else f"value {fmt(leaf['value'])}")
            r = self.f_sm.size(label)
            x = min(mouse[0] + 12, W - r[0] - 16)
            pygame.draw.rect(s, BG, (x - 5, mouse[1] - 29, r[0] + 10, r[1] + 6), border_radius=5)
            text(s, label, self.f_sm, WHITE, (x, mouse[1] - 26))

    def draw(self):
        mouse = pygame.mouse.get_pos()
        self.screen.blit(self.background, (0, 0))
        self.draw_board(mouse)
        self.draw_settings(mouse)
        self.draw_stats()
        self.draw_tree(mouse)
        pygame.display.flip()

    def run(self):
        while True:
            for event in pygame.event.get():
                if event.type == pygame.QUIT or (event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE):
                    pygame.quit()
                    return
                self.handle(event)
            self.update()
            self.draw()
            self.clock.tick(FPS)


if __name__ == '__main__':
    App().run()
