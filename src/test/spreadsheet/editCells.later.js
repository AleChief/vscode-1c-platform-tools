function editCell(row, text) {
	const cell = document.querySelector('td[data-src-row="' + row + '"][data-src-col="1"]');
	cell.click();
	if (row === 8) {
		for (const key of ['ArrowRight', 'ArrowLeft']) {
			document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		}
	}
	cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
	const editor = cell.querySelector('textarea');
	editor.value = text;
	editor.dispatchEvent(new Event('input'));
	return editor;
}

function enter(editor) {
	editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
}

const trace = [];
const mark = (name) => trace.push(name + '@' + Math.round(performance.now()));
for (const type of ['focus', 'blur', 'load']) { window.addEventListener(type, () => mark('window.' + type)); }
document.addEventListener('visibilitychange', () => mark('vis.' + document.visibilityState));
window.addEventListener('error', (event) => vscodeApi.postMessage({ type: 'error', error: event.message }));
function run() {
mark('START ready=' + document.readyState + ' focus=' + document.hasFocus());
enter(editCell(8, 'Поставщик'));
const second = editCell(22, 'Получатель');
const searchField = document.querySelector('input[type="search"]');
window.addEventListener('message', ({ data }) => {
	if (data.type === 'cellSaved') {
		vscodeApi.postMessage({ type: 'trace', text: trace.join(',') });
		if (document.activeElement !== second || second.value !== 'Получатель') {
			throw new Error('ПОТЕРЯН ' + trace.join(','));
		}
		second.value += '\nтовара';
		searchField.focus();
	} else if (data.type === 'saveFailed') {
		if (document.activeElement !== searchField) {
			throw new Error('Отказ в записи прервал ввод в поиске');
		}
		if (second.readOnly || second.value !== 'Получатель\nтовара') {
			throw new Error('После отказа черновик недоступен для правки');
		}
		second.focus();
		second.value += ':';
		second.dispatchEvent(new Event('input'));
		second.blur();
	}
});
}
window.addEventListener('load', () => setTimeout(run));
