document.getElementById("open-cartwise")?.addEventListener("click", () => {
  chrome.tabs.create({ url: "http://localhost:3000" });
});
