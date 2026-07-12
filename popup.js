const checkbox = document.getElementById('toggle');

chrome.storage.local.get(['lmEnabled'], (result) => {
  checkbox.checked = result.lmEnabled !== false; // default: enabled
});

checkbox.addEventListener('change', () => {
  chrome.storage.local.set({ lmEnabled: checkbox.checked });
});
