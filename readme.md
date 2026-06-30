# lyrics-plus-cn

更适合中文用户的 Spicetify Lyrics Plus 版本。

## 功能

- 歌词源保留网易云音乐、QQ 音乐、LRCLIB。
- 自动匹配时优先并发匹配网易云音乐和 QQ 音乐，LRCLIB 兜底。
- 支持同步歌词、逐字歌词、非同步歌词。
- 外语歌可点击“译”显示中文翻译，再次点击隐藏翻译。
- 设置页和主要操作菜单已中文化。

## 预览

![歌词页面](lyrics-page.jpeg)

![设置页面](config-page.jpeg)

## 安装 Spicetify

先安装 Spotify 桌面版，然后按你的系统安装 Spicetify。

macOS / Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/spicetify/cli/main/install.sh | sh
```

Windows PowerShell:

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex
```

安装后执行一次：

```bash
spicetify backup apply
```

如果 Spotify 更新后插件失效，重新执行：

```bash
spicetify apply
```

## 安装本项目

进入 Spicetify 的 CustomApps 目录：

macOS / Linux:

```bash
mkdir -p ~/.config/spicetify/CustomApps
cd ~/.config/spicetify/CustomApps
```

Windows PowerShell:

```powershell
mkdir "$env:APPDATA\spicetify\CustomApps" -Force
cd "$env:APPDATA\spicetify\CustomApps"
```

克隆本项目，并把目录命名为 `lyrics-plus`：

```bash
git clone https://github.com/coolreatd/lyrics-plus-cn.git lyrics-plus
```

启用 CustomApp：

```bash
spicetify config custom_apps lyrics-plus
spicetify apply
```

如果你已经启用了其他 CustomApp，需要保留原有配置，例如：

```bash
spicetify config custom_apps lyrics-plus,marketplace
spicetify apply
```

## 更新

```bash
cd ~/.config/spicetify/CustomApps/lyrics-plus
git pull
spicetify apply
```

Windows 用户把路径换成：

```powershell
cd "$env:APPDATA\spicetify\CustomApps\lyrics-plus"
git pull
spicetify apply
```
