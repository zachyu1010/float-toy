# Float Toy

Visit [zachyu1010/float-toy](https://github.com/zachyu1010/float-toy) for this project's source code.

This project is based on the original [Float Toy by Evan Wallace](https://github.com/evanw/float-toy), with additional floating-point formats and interface improvements.

Use this to build intuition for IEEE 754, BF16, TF32, FP8, and FP4 floating-point formats.
The toy includes 16-bit half, 32-bit float, 64-bit double, BF16, TF32, IEEE-style 8-bit FP8 E4M3 and E5M2 formats, NVIDIA-style FP8 E4M3FN, unsigned FP8 E8M0 and E6M2 scale formats, and NVIDIA-style FP4 E2M1.

[BF16](https://docs.nvidia.com/cuda/cuda-math-api/cuda_math_api/struct____nv__bfloat16.html) has one sign bit, eight exponent bits (bias 127), and seven fraction bits. [TF32](https://docs.nvidia.com/cuda/cuda-math-api/cuda_math_api/struct____nv__tf32.html) uses ten fraction bits with the same exponent range. Both use direct round-to-nearest, ties-to-even conversion in this toy, with signed zeros, gradual underflow, infinity, and NaN.

TF32 displays 19 value bits in an illustrative FP32-aligned 32-bit hex word; the low 13 bits are always zero and are omitted from the grid. Hex editing clears those low bits. NVIDIA does not specify a portable native TF32 storage layout. This toy models TF32 values and does not simulate every Tensor Core instruction's rounding or subnormal flushing behavior.

[NVIDIA-style FP4 E2M1](https://docs.nvidia.com/cuda/cuda-math-api/cuda_math_api/struct____nv__fp4__e2m1.html) has one sign bit, two exponent bits (bias 1), and one fraction bit. Its magnitudes are 0, 0.5, 1, 1.5, 2, 3, 4, and 6, including both signed zeros. Conversion rounds to nearest, ties to even, saturates overflow and infinity to ±6, and maps NaN input to +6, as specified by [NVIDIA's conversion API](https://docs.nvidia.com/cuda/cuda-math-api/cuda_math_api/group__CUDA__MATH__FP4__MISC.html). One hex digit encodes one FP4 value. Block scaling is not applied.

Signed FP8 conversion rounds to nearest, ties to even. The toy's IEEE-style E4M3 and E5M2 overflow to signed infinity at magnitudes of 248 and 61440, respectively. E4M3FN has no infinity encoding and uses saturating conversion to ±448, including for infinite inputs. Underflow rounds to subnormal values or signed zero.

[E8M0](https://onnx.ai/onnx/technical/float8.html#e8m0) uses eight exponent bits with bias 127, representing powers of two from 2⁻¹²⁷ to 2¹²⁷. The toy rounds up and saturates, following the usual MX scale conversion policy.

[E6M2](https://hifloat.gccorg.com/docs/zh/hifloat4/white_paper/hifloat4_format_for_language_model_inference.html#scaling-metadata) uses the unsigned HiFloat4 scale encoding: six exponent bits with bias 48 and two fraction bits, with a finite range from 2⁻⁴⁸ to 49,152. The toy rounds to nearest, ties to even, and saturates.

Both unsigned formats reserve 0xFF for NaN and have no zero, subnormals, or infinity. In this toy, zero (including -0) and positive underflow become the smallest finite value, positive overflow and infinity become the largest finite value, and negative inputs and NaN become NaN. These are the toy's conversion policies; encoding rules alone do not specify every conversion case.

Run the regression tests with `node --test tests/*.test.cjs`.
