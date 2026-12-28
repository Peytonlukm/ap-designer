# AP 射频参数

新建图纸时，把 `type` 和 `rf` 放在清单的 `floors[].aps[]`。修改已有工程时，先用 `list` 核对图纸和 AP ID，再用 `edit` 将同样的字段放进操作的 `values`。浏览器端可在「射频 → AP 射频参数」选中设备，或在「对象」里勾选多个 AP 后批量编辑。各频段独立设置。

## 型号和参数来源

从 [型号库](../assets/ap-catalog.json) 选取精确的 `presetId`。选定型号后，编辑器按频段载入规划值和资料链接，再应用显式覆盖。更换预设时保留安装高度和已有信道，重新核对天线参数。自定义型号用 `type` 和空的 `rf.presetId`。安装高度 `heightM` 以米计，范围 0.2–20，留空使用图纸默认值，初始为 2.7 m。

核对厂商规格时记录 SKU、区域、频段、天线配置和功率口径。区分每链与整机合计输出、峰值与等效增益。工作设置未确认时使用 `status: "assumed"`。实际工作设置核实后才用 `confirmed`。把资料写入该频段的 `sources` 数组，每项含 `url`、`label`、`fields`、`conditions` 和 `checkedOn`。设备上限 `maxTxDbm` 仅用于参考。控制器的档位或百分比需要该型号的映射表。

## 功率输入

`designer.py list` 的每张图都有只读的 `effectiveEirpDbm[AP编号][频段]`，表示按当前模式计算的主轴工作 EIRP。空值表示该射频未启用或参数不全。实际参与规划的频段还受图纸的信道规划设置限制。修改时只写 `rf.radios` 中该方式对应的输入字段，其他模式的暂存值不会参与计算。

| mode | 输入 | 工作 EIRP（dBm） |
| --- | --- | --- |
| eirp | eirpDbm | 直接使用 |
| eirpMw | eirpMw | 10 × log10(eirpMw) |
| conducted | txDbm | txDbm + G − L |
| conductedMw | txMw | 10 × log10(txMw) + G − L |
| backoff | referenceDbm、backoffDb | referenceDbm − backoffDb + G − L |

G 为该频段天线增益 `gainDbi`，L 为馈线损耗 `feederLossDb`，默认 0 dB。mW 值必须大于零。前两种方式已包含增益和馈线损耗。后面三种方式使用射频总传导输出。回退量相对于明确给出的参考输出，不能用功率等级编号替代。缺少计算所需的值时，编辑器提示待配置。参考 [Cisco 的功率换算与链路预算说明](https://www.cisco.com/E-Learning/bulk/guest/celc/fwl/PDF/lab3_2_3.pdf#page=5)。

下面是一个演示用的清单条目，20 mW 传导输出、6 dBi 增益和 1 dB 损耗对应约 18.01 dBm 的主轴 EIRP。

```json
{
  "id": "sector", "name": "AP-01", "point": [180,190], "type": "定向演示",
  "rf": {
    "heightM": 2.7,
    "radios": {
      "5": {
        "enabled": true, "mode": "conductedMw", "txMw": 20,
        "gainDbi": 6, "feederLossDb": 1, "channelMode": "auto",
        "pattern": "directional", "azimuthDeg": 90, "downtiltDeg": 15,
        "horizontalBeamwidthDeg": 90, "verticalBeamwidthDeg": 60,
        "maxAttenuationDb": 25, "status": "assumed"
      }
    }
  }
}
```

## 定向预测

旧工程和普通吸顶 AP 默认 `pattern: "omni"`，方向衰减为 0。选 `directional` 后，按图纸上方为 0°，顺时针到右侧为 90°。下倾角相对水平，正下方为 90°。水平与垂直波宽均填半功率全宽。缺省的 90° × 60°、25 dB 衰减上限是规划假设。优先采用设备对应频段的实测方向图或规格数据。

按发射天线朝向和下倾角把三维路径转到天线局部坐标系。水平和垂直离轴角分别除以对应波宽得 h、v，方向衰减取 min(上限, 12 × (h² + v²)) dB。单轴偏离半个波宽时约损失 3 dB。公式借用 [3GPP TR 38.901 表 7.3-1](https://www.etsi.org/deliver/etsi_tr/138900_138999/138901/18.01.00_60/tr_138901v180100p.pdf#page=26) 的简化形式。模型仅调整发射端，接收端沿用原有增益假设。覆盖、干扰预测和自动信道评估使用相同的发射衰减。实测点保留原读数。波束赋形、反射、旁瓣、设备负载和现场材质仍需实测复核。

## 续改和批量应用

页面导出的 AP 参数 JSON 用 `updates[].apId` 或 `matchModel` 匹配当前图纸，直接填写 `model`、`presetId`、`heightM` 和 `radios`。用「保存与导出 → 导入本图对象 / AP 参数」预览差异。批量修改功率时同时设置 `mode` 和对应数值，修改天线时指定 `pattern`。频段键为 `"2.4"`、`"5"`、`"6"`。手动信道用 `channelMode: "manual"`、`primaryChannel`、`widthMHz` 和可选的 `centerChannel`。热力图默认查看 5 GHz，其他频段还需在图纸的信道规划中启用。
