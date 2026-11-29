# 主题包

每个主题是 `themes/<id>/` 下的一个文件夹，并在 `index.json` 里登记一行 `{"id", "name"}`。打字、纸张移动、存储、菜单等逻辑都在 `app.js`、`mechanism.js` 里，主题只提供外观和坐标。

坐标都是设计稿像素：画布为 1585×992，原点在左上角。

## theme.json

| 字段 | 作用 |
| --- | --- |
| `name`, `brand` | 设置里显示的名字；顶栏左上角的字 |
| `print` | 打字点 `[x, y]`。光标固定在这里不动，纸会移动 |
| `paper` | 纸的初始位置和尺寸、左右边距；`clipTop`/`clipBottom` 是纸可见区域的上下边界（下边界通常是滚筒顶） |
| `text` | 字体、墨色、正文与标题的 `[字号, 字宽]`、各行间距；`refCaret` 只在对照参考图（`?ref`）时使用 |
| `layers` | 静态贴图 `{src, x, y, w, h, z}`。`role: "lever"` 是换行杆，回车时绕 `pivot` 转动 `swing` 度 |
| `gauge` | 压力表指针的圆心，`zero` 是 0 bar 对应的角度，`perBar` 是每 bar 转过的角度 |
| `controls` | 可以点的东西：`kind` 为 `toggle` / `hotspot` / `button` / `knob`，`action` 为 `sound` / `feed`（换纸）/ `return`（回车）/ `papers`（打开文稿）/ `focus`（专注）/ `pageUp` / `pageDown`（翻页，只在 screen 模式下有用） |
| `mode` | `paper`（默认，打字机：纸动，打字点不动）或 `screen`（显示屏：页面不动，光标跟着文字走，写满一页整页翻过去）。`screen` 模式要配 `screen: {bottom, firstY, flash, caretGap}`：`bottom` 是一页最后一行允许的位置，`firstY` 是后续各页第一行的位置，`flash` 是翻页时闪一下的区域；另外用 `inkZ` 把文字放到设备图层上面 |
| `texts` | 程序实时更新的文字（LCD、页码等），`tpl` 里可以用 `{page}` `{pages}` `{words}` `{title}` `{status}` |
| `lamps` | 指示灯，平时微亮，每打一个字闪一下 |
| `mechanism` | 玻璃窗里会动的零件：`box` 是窗口区域，`palette` 是金属颜色，`train` 是齿轮组（第一个齿轮用 `at` 定位，之后每个都朝 `toward` 方向和上一个啮合），另有 `balance`、`escape`、`crosshead`、`lever`、`flywheel`，都可以省略；飞轮可以设 `spokes` 做成带辐条的轮子，设 `rod: false` 去掉连杆。整个 `mechanism` 和 `gauge` 也可以不写 |

层级参考：纸 1，机身 3，机芯画布 4，压在机芯上面的贴图 5，指针和控件 6，压在纸上面的部件 7，换行杆 8，光标 9。

## theme.css

用 CSS 变量设置页面、顶栏、底栏、纸张和光标的颜色（`--page`、`--hdr`、`--caret`、`--paper-a/b/c` 等），也在这里写品牌字体、指针（`#needle i`、`#needle b`）和控件的样式。

## 制作素材

把参考图里的静态部分（机身、滚筒、旋钮等）裁成透明 PNG，导出为两倍分辨率；会动的零件要从图里抹掉，改在 `mechanism` 里描述，由程序建模和驱动。两套现有主题的处理脚本在 `tools/themes/` 里，可以作为参考：`flatprep.py` 对应白瓷纪元，`vintageprep.py` 对应旧日书房，`einkprep.py` 对应电子纸，`wasteprep.py` 对应废土终端（脚本里的参考图路径需要改成你自己的）。
