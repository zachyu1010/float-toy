# Float Toy

Visit [http://evanw.github.io/float-toy/](http://evanw.github.io/float-toy/) to play around.
Use this to build intuition for IEEE 754 and FP8 floating-point formats.
The toy includes 16-bit half, 32-bit float, 64-bit double, IEEE-style 8-bit FP8 E4M3 and E5M2 formats, NVIDIA-style FP8 E4M3FN, and unsigned FP8 E8M0 and E6M2 scale formats.

Signed FP8 conversion rounds to nearest, ties to even. The toy's IEEE-style E4M3 and E5M2 overflow to signed infinity at magnitudes of 248 and 61440, respectively. E4M3FN has no infinity encoding and uses saturating conversion to ±448, including for infinite inputs. Underflow rounds to subnormal values or signed zero.

[E8M0](https://onnx.ai/onnx/technical/float8.html#e8m0) uses eight exponent bits with bias 127, representing powers of two from 2⁻¹²⁷ to 2¹²⁷. The toy rounds up and saturates, following the usual MX scale conversion policy.

[E6M2](https://hifloat.gccorg.com/docs/zh/hifloat4/white_paper/hifloat4_format_for_language_model_inference.html#scaling-metadata) uses the unsigned HiFloat4 scale encoding: six exponent bits with bias 48 and two fraction bits, with a finite range from 2⁻⁴⁸ to 49,152. The toy rounds to nearest, ties to even, and saturates.

Both unsigned formats reserve 0xFF for NaN and have no zero, subnormals, or infinity. In this toy, zero (including -0) and positive underflow become the smallest finite value, positive overflow and infinity become the largest finite value, and negative inputs and NaN become NaN. These are the toy's conversion policies; encoding rules alone do not specify every conversion case.

Run the FP8 regression tests with `node --test tests/fp8.test.cjs`.
