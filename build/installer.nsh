!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "欢迎安装 $(^Name)"
  !define MUI_WELCOMEPAGE_TEXT "UniApply 是一款适合大学申请规划的桌面助手。$\r$\n$\r$\n你可以用它进行选校、背景评估、申请时间线管理、材料归档和录取结果整理。$\r$\n$\r$\n除地图功能外，本软件核心能力默认纯本地运行，不会联网上传你的 GPA、托福、文书和申请记录。$\r$\n$\r$\n本安装向导支持选择安装位置，请点击“下一步”继续。"
  !insertmacro MUI_PAGE_WELCOME
!macroend
