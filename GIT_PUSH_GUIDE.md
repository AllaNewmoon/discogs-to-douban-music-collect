# D2D v0.7.0：同步到 GitHub 与 Gitee

> `git push` 是把本地更新上传到远程；`git pull` 是把远程更新拉到本地。下列地址请改成自己的账号名和仓库名。以下操作在 **项目根目录** 执行（与 `manifest.json` 同级），不要把 ZIP 文件本身当成项目源码提交。

## A. 已经有一个 Git 仓库（推荐保留原有提交历史）

1. 解压 ZIP，把 `D2D-0.7.0` 里面的文件复制到**现有仓库根目录**，覆盖同名源码文件（保留 `.git` 文件夹）。
2. 在现有仓库根目录运行：

```bash
git status
git add -A
git commit -m "release: D2D v0.7.0 — Bandcamp cover and label fallback"
git branch --show-current
git remote -v
```

3. 如果 `origin` 已指向 GitHub，只需要首次添加 Gitee（如已存在则跳过）：

```bash
git remote add gitee https://gitee.com/YOURNAME/YOURREPO.git
```

4. 假设当前分支为 `main`：

```bash
git push origin main
git push gitee main
```

若当前分支是 `master`，把上面命令中的 `main` 改为 `master`。如果 `origin` 不指向 GitHub，先检查 `git remote -v`，可以用 `git remote add github ...` 再 `git push github main`，不要不加检查就覆盖原来的 origin。

## B. 从 ZIP 建立一个全新仓库

1. 在 GitHub 和 Gitee 分别创建一个**空仓库**（不要初始化 README、LICENSE 或 .gitignore）。
2. 解压 ZIP，进入 `D2D-0.7.0` 目录后运行：

```bash
git init
git branch -M main
git add .
git commit -m "release: D2D v0.7.0"
git remote add github https://github.com/YOURNAME/YOURREPO.git
git remote add gitee https://gitee.com/YOURNAME/YOURREPO.git
git push -u github main
git push -u gitee main
```

## 后续更新

```bash
git add -A
git commit -m "describe your change"
git push github main
git push gitee main
```

如果现有远程库已经包含其他人提交的内容，**不要 `git push --force`**。先 `git fetch <remote>`，检查差异并视情况 `git pull --rebase <remote> <branch>`，有冲突需要手动解决。

GitHub HTTPS 认证不能使用账号密码作为 Git 密码；请使用浏览器凭据管理器、Personal Access Token 或 SSH Key。Gitee 同样要配置能推送仓库的凭据。不要把令牌写进代码或仓库 URL 后提交。
