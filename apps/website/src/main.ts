/// <reference types="vite/client" />
import "./style.css"

const app = document.querySelector<HTMLDivElement>("#app")

if (!app) {
  throw new Error("缺少挂载节点 #app")
}

app.textContent = "Watchpost"
