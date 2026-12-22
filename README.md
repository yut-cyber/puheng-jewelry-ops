# 璞衡 · 珠宝经营系统

面向店长、区域运营、商品、定价和财务管理人员的月度经营工作台。

## 本地打开

双击 `site/index.html` 即可查看。也可以在项目目录执行 `python -m http.server 8000 --directory site`，然后访问 [本地工作台](http://localhost:8000)。网页采用原生 HTML、CSS 和 JavaScript，运行时无需安装应用依赖。

页面默认显示三家虚构门店的六个月演示记录。在「数据管理」切换到正式工作区，添加门店，再按月份填报经营实际、目标、黄金、风险与竞品。正式数据保存在当前浏览器和访问地址下。换设备或从本地切换到部署地址时，通过 JSON 备份迁移。多人登录、跨设备同步和角色权限需要服务端接入。

## 资料与功能映射

| 文件夹 | 业务口径 | 系统功能 |
| --- | --- | --- |
| 经营模型 · R-OEM | 客流、成交率、件单价、连带率、毛利率与费用 | 经营总览、同店环比、利润偏差、门店对标、行动跟踪 |
| 经营结构模型 · G-OEM | 新品与换新双漏斗、克账、元账、净敞口 | 单克毛利、经营及财务损益、金价变动情景 |
| 风险模型 · S-RM | 预算金价 ROI、现金安全、保本与六因子人才风险 | 五项信号、店型对标、门店预警排序、整改行动 |
| 竞品竞争模型 · C-RM | 实付克价、三法份额估算、威胁度、跟价保本 | 竞品情报、价差与应战测算、带证据的行动登记 |

零售经营利润使用实际销售成本和费用。黄金页使用黄金、按件及服务贡献重建利润，并扣除库存资金成本。两页结果需要使用同期间的同口径数据核对。

## GitHub Pages

当前以公开仓库发布。[打开线上工作台](https://yut-cyber.github.io/puheng-jewelry-ops/)。

仓库 Settings → Pages 使用 GitHub Actions。向 `main` 推送 `site/` 或发布工作流的变更将触发自动部署，也可手动运行 `Publish to GitHub Pages`。部署范围为 `site/`。

私有仓库支持 Pages 的范围取决于 GitHub 套餐。限制 Pages 访问权限需要 GitHub Enterprise Cloud 组织。公开 Pages 适合展示演示站点，私有仓库本身不会限制网站访客。仓库与部署产物应只包含应用和虚构演示数据，正式填报、原始资料和浏览器备份应留在指定的数据工作区。 [GitHub Pages 发布来源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [私有发布访问控制](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/about-privately-published-github-pages-sites)

## 视觉资产

首页主图 `site/assets/gold-ring.webp` 使用内置 ImageGen 生成。提示词为在右侧表现不对称的镜面黄金环与暖光洞石台座，左侧保留暖白留白，呈现极简、写实的产品摄影。
