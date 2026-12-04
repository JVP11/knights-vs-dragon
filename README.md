# Knights vs Dragon

**Adversarial search · Interactive game-tree analysis · Python & JavaScript**

An educational asymmetric strategy game with Minimax, Alpha-Beta pruning, move ordering, a browser interface, Pygame desktop version and Jupyter analysis notebook.

> The original JavaScript search engine and its tests are published. Full browser UI, desktop game, notebook and captured screenshots remain in the prepared distribution.

[![Verify engine](https://github.com/JVP11/knights-vs-dragon/actions/workflows/verify.yml/badge.svg)](https://github.com/JVP11/knights-vs-dragon/actions/workflows/verify.yml)

## Run the published engine

With Node.js 22 or newer:

```bash
node --test tests/engine.test.js
node tests/benchmark.js
```

These commands reproduce the core algorithm checks without the browser interface.

## System architecture

```mermaid
flowchart TD
    UI[Browser game interface] --> C[Application controller]
    C --> R[Game state and legal moves]
    C --> W[Web Worker]
    W --> E[Adversarial search engine]
    E --> M[Minimax]
    E --> A[Alpha-Beta pruning]
    E --> O[Ordered Alpha-Beta]
    E --> C
```

## Recorded local benchmark

Same initial board, evaluation function and depth five:

| Algorithm | Nodes explored |
| --- | ---: |
| Minimax | 1449 |
| Alpha-Beta | 141 |
| Ordered Alpha-Beta | 141 |

Both Alpha-Beta variants visited 90.3% fewer nodes than Minimax on this position and returned the same evaluation score. These are local test results, not a universal speedup.

## Verification scope

The JavaScript search engine was tested and actual browser gameplay was captured locally. Full application UI and screenshot publication is pending; the desktop implementation has not been comprehensively validated.

[Engineering portfolio](https://github.com/JVP11)
