# Knights vs Dragon

**Adversarial search · Interactive game-tree analysis · Python & JavaScript**

An educational strategy game that exposes the decision-making process of Minimax, Alpha-Beta pruning and move ordering. The original project includes an interactive browser game, a Pygame version and a detailed Jupyter notebook.

![Actual game running in browser](docs/media/gameplay.png)

## Engineering highlights
- 8 × 8 game board, asymmetric legal moves and terminal-state rules.
- Minimax, Alpha-Beta and ordered Alpha-Beta; three evaluation functions.
- Background search via Web Worker, interactive game tree, move history and Oracle heuristic estimates.
- Python desktop implementation and notebook for custom trees and batch analysis.

## Architecture
![System architecture](docs/media/architecture.svg)

## Search workflow
![Search workflow](docs/media/search-flow.svg)

## Run locally
```bash
python -m http.server 8000
```
Open `http://localhost:8000/web/`. The browser game has no backend dependency. External font requests can fall back to system fonts.

Desktop version: `python -m pip install -r requirements.txt`, then `python knights_dragon_game.py`.

Notebook: open `GameTree_Analyzer_Minimax_AlphaBeta.ipynb` in Jupyter and install dependencies required by the notebook. Outputs have been cleared in this distribution.

## Verification and benchmark

[![Engine verification](https://github.com/JVP11/knights-vs-dragon/actions/workflows/verify.yml/badge.svg)](https://github.com/JVP11/knights-vs-dragon/actions/workflows/verify.yml)

[Reviewed archive import](https://github.com/JVP11/knights-vs-dragon/actions/runs/47271996938) passed engine tests and Python syntax verification. Depth five: 1,449 Minimax nodes versus 141 Alpha-Beta nodes at the same score (90.3% fewer on this position).

```bash
node --test tests/engine.test.js
node tests/benchmark.js
```
See [recorded benchmark](docs/benchmark.json) for a local run. Times depend on the machine; the deterministic node counts are more useful for comparison. This tests the JavaScript engine, not the entire Python desktop program. Oracle probability estimates have not been independently calibrated in this review.

## Screenshots
![Actual menu rendered from original code](docs/media/menu.png)

Screenshots were captured from the original browser code using headless Chromium with local assets inlined and external fonts omitted. The game was started in AI-versus-AI mode.

## Distribution
Original code preserved; added documentation, screenshots, test suite and CI workflow. The original report, tunnel logs and transient public URL were omitted. Licensing and public-release approval remain with the project owner.
