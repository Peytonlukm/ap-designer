# AP Designer

[中文](#中文) | [English](#english)

## 中文

AP Designer 是一个面向 Codex 的技能，可将楼层平面图转成离线、可编辑的 Wi-Fi AP 与布线规划 HTML。项目支持多个楼层或图纸，每张图在独立标签页中规划和保存。

### 功能

- 基于 PNG、JPEG 或 PDF 平面图创建项目，也可通过清单标注房间、墙体和规划区域。
- 用统一清单生成并编辑墙、门窗、结构柱、楼梯、电梯井、管道井、坡道、工位和家具。热力图面板可检查参与计算的墙、门窗、柱和手工障碍。
- 放置 AP、绘制线缆、附加现场照片，并管理每张图的对象。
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

- Create projects from PNG, JPEG, or PDF floor plans, with optional manifest-based room, wall, and planning-area annotations.
- Generate and edit standard walls, doors, windows, columns, fixed facilities and furniture from a shared manifest. The heat map panel can show which objects attenuate the active band.
- Place access points, draw cables, attach site photos, and manage objects on each drawing.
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
