const onBox = document.getElementById('on');
const colorBox = document.getElementById('color');
chrome.storage.local.get(['on', 'color'], v => {
  onBox.checked = v.on !== false;
  colorBox.value = v.color || 'sky';
});
onBox.addEventListener('change', () => chrome.storage.local.set({ on: onBox.checked }));
colorBox.addEventListener('change', () => chrome.storage.local.set({ color: colorBox.value }));
