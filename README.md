# OpenLure

假饵设计、仿真与出图。双击 `dist/OpenLure.html` 就能用，不需要联网或安装。

- **设计：** 米诺、小胖子、VIB、铅笔、铁板等模板，改外形、舌板、配重和材料，实时给出重量、重心、浮力、惯量和静水姿态。
- **抛投：** 六自由度飞行，包含空气阻力、翻滚、放线张力和转移配重。
- **水中：** 拖曳摆动、下沉、泳层，可以扫描收线速度。
- **流场：** 三维非定常计算，水和空气都能算，优先用显卡（WebGPU），没有时用 CPU。
- **图纸和制造：** A3 工程图（PDF、1:1 DXF、SVG），对开外壳、舌板和两半模具的 STL。

计算没有经过实物校准，适合比较方案。模型出处、对照结果、假设和已知不足见软件里的“依据和误差”页和 [docs/validation.md](docs/validation.md)。

## 开发

```
npm install
npm run build      # 生成 dist/OpenLure.html
npm test
npm run validate   # 重算验证数字，约两分钟
node scripts/kernel.mjs   # 只在修改流场内核后需要，要求 clang 和 wasm-ld
```

`src/core` 外形和质量，`src/physics` 快速模型，`src/cfd` 三维流场，`src/cad` 图纸和实体，`src/view` 界面。单位：设计用 mm 和 g，物理计算用 SI；体坐标 x 向前、y 向左、z 向上。
