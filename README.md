# Knights vs Dragon

**Adversarial search · Interactive game-tree analysis · Python & JavaScript**

An educational asymmetric strategy game with Minimax, Alpha-Beta pruning, move ordering, a browser interface, Pygame desktop version and Jupyter analysis notebook.

> Repository staging: the original source, captured screenshots and reproducible tests are in the prepared local distribution; their full upload is pending.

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

The JavaScript search engine was tested and actual browser gameplay was captured locally. Full source and screenshot publication is pending; the desktop implementation has not been comprehensively validated.

[Engineering portfolio](https://github.com/JVP11)
