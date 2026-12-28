# AP Designer `v2.3.0`

[中文](#中文) | [English](#english) | [变更日志 / Changelog](CHANGELOG.md)

## 中文

AP Designer 是一个面向 Codex 的技能，可将楼层平面图转成离线、可编辑的 Wi-Fi AP 与布线规划 HTML。项目支持多个楼层或图纸，每张图在独立标签页中规划和保存。

### 功能

- 可用 `python scripts/designer.py build --blank -o editor.html` 创建空白离线编辑器。通过「导入图纸或工程」添加 PNG、JPEG 或 WebP 底图，再从概览校准比例、放置 AP 并查看覆盖预测。保存离线 HTML 可保留全部楼层，浏览器草稿不会更新原文件。

- [AP 参数](references/radios.md)支持按频段输入 EIRP 或传导功率（dBm、mW）、参考功率与回退量，并可按方位角、下倾角及波宽估算定向覆盖。
- 从源 AP 向同层一个或多个目标复制选定属性，应用前预览差异，整批可撤销。共享型号库包括 Cisco CW9172I。
- 热力图用灰纹显示覆盖排除区，覆盖率按纳入计算的网格统计。

- 基于 PNG、JPEG 或 PDF 平面图创建项目，也可通过清单标注房间、墙体和规划区域。
- 内置 37 种扁平化 CAD 风格组件库（双线材质填充墙体、玻璃幕墙、门窗、旋转门、钢柱/混凝土柱、楼梯/扶梯/电梯/管道井/挑空、工位组与家具等），支持可视化非模态组件库面板与 >1500 组件轻量渲染模式；射频面板可检查参与计算的障碍衰减。
- 左侧 56px 精简工具栏配合无边框画布与右侧 4 标签栏（概览 · 对象 · 照片 · 射频），支持放置 AP、绘制线缆、附加现场照片与折叠式射频参数管理。
- 顶部更多菜单提供独立的「清除所有 AP 与布线」与「清除添加的墙体布局」（基于不可变 `baseComponents` 基准，回退至技能输出时的初始墙体）。
- 在完成比例校准后，查看线缆长度估算、覆盖预测、自动信道规划和距离提示。
- 调整墙体衰减、AP 射频参数和模型假设；导入相邻 AP、楼层偏移和测量点。
- 保存可继续编辑的 HTML，导出项目 JSON，以及单图 SVG 或 PNG；支持导入既有 v12 单图工程。

生成的规划页面可离线使用，当前编辑器界面以中文为主。覆盖和干扰结果是基于输入参数的估算，需结合现场勘测验证；线缆估算也需要结合实际走线路径、上下引及余量复核。

### 安装和使用

1. 将本仓库克隆或复制到 Codex 的技能目录，文件夹命名为 `ap-designer`。例如：

   ```bash
   git clone https://github.com/Peytonlukm/ap-designer.git ~/.codex/skills/ap-designer
   ```

2. 准备 Python 3.10 或更高版本及 Pillow。处理 PDF 还需要在 PATH 中提供 Poppler 的 `pdfinfo` 和 `pdftoppm`；也可先将 PDF 页面转换为图片。
3. 在 Codex 中提供平面图，并提出需求，例如：`用 $ap-designer 把这些楼层图做成可编辑的 AP 和布线规划。`

也可以在仓库根目录直接使用命令行生成示例并查看项目内容：

```bash
python scripts/designer.py build --manifest assets/examples/design-input.json -o AP-Plan.html
python scripts/designer.py list AP-Plan.html
```

在浏览器中打开生成的 `AP-Plan.html`。更详细的清单格式、PDF 处理和编辑命令见 [工作流程](references/workflow.md)，技能使用说明见 [SKILL.md](SKILL.md)。

### 数据提示

生成的 HTML 可能包含所用平面图、规划对象及嵌入的现场照片；分享前请检查文件内容和接收范围。仓库内的平面图为示例图。

## English

AP Designer is a Codex skill for turning floor plans into offline, editable HTML for Wi-Fi access-point and cabling planning. A project can contain multiple floors or drawings, each planned and saved in its own tab.

### Features

- Start with `python scripts/designer.py build --blank -o editor.html` and import a PNG, JPEG or WebP in the browser. The floor overview guides calibration, AP placement and coverage estimates. Save an offline HTML to keep all floors independently of browser drafts.
- Preview and copy selected AP properties to other APs on the same floor with one undo. The shared catalog includes Cisco CW9172I. Hatched coverage exclusions do not count towards the sampled area.

- [Per-band RF inputs](references/radios.md) support EIRP or conducted power in dBm or mW, reference power with backoff, and directional antenna estimates.

- Create projects from PNG, JPEG, or PDF floor plans, with optional manifest-based room, wall, and planning-area annotations.
- Generate and edit 37 CAD-style standard components (two-pass hatched walls, curtain walls, doors/revolving doors, windows, concrete/steel columns, stairs/escalators/lifts/shafts/voids, desk clusters, and furniture) via a visual non-modal component flyout, with automatic simplified rendering above 1,500 components.
- Flat workbench UI with a 56px left tool rail, edge-to-edge canvas, and a structured 4-tab inspector (`概览 · 对象 · 照片 · 射频`) with collapsible RF sections and live summary badges.
- Separate cleanup actions under the top `···` menu: clear all APs & cables without touching layouts, or restore user-added walls/components back to the immutable skill-generated `baseComponents` baseline while keeping APs, cables, and photos.
- After scale calibration, view cable-length estimates, predicted coverage, automatic channel planning, and distance-based warnings.
- Adjust wall attenuation, AP radio parameters, and modeling assumptions; add neighboring APs, floor offsets, and measured points.
- Save editable HTML, export project JSON and individual drawings as SVG or PNG, and import an existing v12 single-floor project.

The generated planner works offline; its current interface is primarily in Chinese. Coverage and interference outputs are estimates based on the inputs and should be validated with an on-site survey. Verify cable estimates against actual routes, vertical drops, and slack.

### Installation and use

1. Clone or copy this repository into your Codex skills directory as `ap-designer`. For example:

   ```bash
   git clone https://github.com/Peytonlukm/ap-designer.git ~/.codex/skills/ap-designer
   ```

2. Prepare Python 3.10 or later and Pillow. PDF input also requires Poppler's `pdfinfo` and `pdftoppm` on PATH; alternatively, convert PDF pages to images first.
3. Give Codex your floor plans and a request such as: `Use $ap-designer to create an editable AP and cabling plan for these floors.`

You can also build the bundled example and inspect the project from the repository root:

```bash
python scripts/designer.py build --manifest assets/examples/design-input.json -o AP-Plan.html
python scripts/designer.py list AP-Plan.html
```

Open the generated `AP-Plan.html` in a browser. See the [workflow guide](references/workflow.md) for manifests, PDF handling, and editing commands, and [SKILL.md](SKILL.md) for the skill instructions.

### Data

Generated HTML may contain the supplied floor plans, planning objects, and embedded site photos. Review its contents and intended recipients before sharing. The plans in this repository are examples.
