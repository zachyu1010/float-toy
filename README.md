# Float Toy

Visit [http://evanw.github.io/float-toy/](http://evanw.github.io/float-toy/) to play around.
Use this to build intuition for the IEEE floating-point format.
The toy includes 16-bit half, 32-bit float, 64-bit double, IEEE-style 8-bit FP8 E4M3 and E5M2 formats, and NVIDIA-style FP8 E4M3FN.

FP8 conversion rounds to nearest, ties to even. The toy's IEEE-style E4M3 and E5M2 overflow to signed infinity at magnitudes of 248 and 61440, respectively. E4M3FN has no infinity encoding and uses saturating conversion to ±448, including for infinite inputs. Underflow rounds to subnormal values or signed zero.

Run the FP8 regression tests with `node --test tests/fp8.test.cjs`.
