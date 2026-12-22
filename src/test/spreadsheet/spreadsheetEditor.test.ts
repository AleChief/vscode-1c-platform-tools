import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { renderSpreadsheetHtml, spreadsheetWebviewDir, type SpreadsheetDto } from '../../features/spreadsheet/spreadsheetHtml';
import { fixturePath } from '../fixtures/helpers/fixturePath';

suite('Редактор табличного документа', () => {
	for (let i = 1; i <= Number(process.env.REPEATS ?? '1'); i++) {
	test('повтор ' + i, async function () {
		this.timeout(8000 + Number(process.env.DELAY ?? '0'));
		await new Promise((r) => setTimeout(r, Number(process.env.DELAY ?? '0')));
		const started = Date.now();
		const { sheet, version } = JSON.parse(
			fs.readFileSync(fixturePath('spreadsheet', 'invoice.json'), 'utf8')
		) as { sheet: SpreadsheetDto; version: string };
		const dir = spreadsheetWebviewDir(path.resolve(fixturePath(), '../../..'));
		const html = renderSpreadsheetHtml(sheet, 'Накладная', 'test', dir, version);
		const scenario = fs.readFileSync(fixturePath('..', 'spreadsheet', 'editCells.js'), 'utf8');
		const panel = vscode.window.createWebviewPanel('testSpreadsheet', 'Накладная', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: process.env.RETAIN === '1' });
		const lines: string[] = [];
		const log = (text: string) => lines.push(`${Date.now() - started} ${text}`);
		const subs = [
			panel.onDidChangeViewState((e) => log(`панель visible=${e.webviewPanel.visible} active=${e.webviewPanel.active}`)),
			vscode.window.onDidChangeWindowState((e) => log(`окно focused=${e.focused}`)),
			vscode.window.tabGroups.onDidChangeTabs((e) => log('вкладки +' + e.opened.map((x) => x.label).join('|') + ' -' + e.closed.map((x) => x.label).join('|') + ' ~' + e.changed.map((x) => x.label).join('|'))),
		];
		const dump = setTimeout(() => console.log(`ЗАВИС ${i}\n    ` + lines.join('\n    ') + '\n    активная вкладка=' + vscode.window.tabGroups.activeTabGroup.activeTab?.label + ' окно=' + vscode.window.state.focused + '\nКОНЕЦ'), 6500);
		log(`старт visible=${panel.visible} active=${panel.active} окно=${vscode.window.state.focused}`);
		const beat = process.env.BEAT === '0' ? '' : `
const dbg = []; const dmark = (n) => dbg.push(n + '@' + Math.round(performance.now()));
for (const t of ['focus', 'blur', 'load']) { window.addEventListener(t, () => dmark('win.' + t)); }
for (const t of ['focusin', 'focusout']) { document.addEventListener(t, (e) => dmark(t + '.' + e.target.tagName)); }
const beat = () => vscodeApi.postMessage({ type: 'trace', text: 'hasFocus=' + document.hasFocus() + ' vis=' + document.visibilityState + ' active=' + document.activeElement?.tagName + ' ' + dbg.splice(0).join(',') });
setTimeout(beat, 300); setTimeout(beat, 1000); setInterval(beat, 2500);`;
		try {
			const selections: number[][] = [];
			const result = await new Promise<string>((resolve, reject) => {
				let rejected = false;
				panel.webview.onDidReceiveMessage((message) => {
					if (message.type !== 'trace') { log('сообщение ' + message.type + ' ' + (message.row ?? message.error ?? '')); }
					if (message.type === 'trace') {
						log('стр ' + message.text);
					} else if (message.type === 'select') {
						selections.push([message.row, message.column]);
					} else if (message.type === 'setText') {
						const { row, column } = message;
						if (row === 8) {
							void panel.webview.postMessage({ type: 'cellSaved', row, column, version });
						} else if (!rejected) {
							rejected = true;
							void panel.webview.postMessage({ type: 'saveFailed', row, column, error: 'Запись запрещена' });
						} else {
							resolve(message.text);
						}
					} else {
						reject(new Error(message.error));
					}
				});
				panel.webview.html = process.env.WRAP === '1' ? html.replace('</script>', () =>
					`\n${beat}\nwindow.addEventListener('load', () => setTimeout(() => {\n${scenario}}));</script>`) : html.replace('</script>', () => '\n' + beat + '\n' + scenario + '</script>');
			});
			assert.deepEqual(selections, [[8, 1], [8, 5], [8, 1], [22, 1]]);
			assert.equal(result, 'Получатель\nтовара:');
		} finally {
			subs.forEach((x) => x.dispose());
			panel.dispose();
			clearTimeout(dump);
			console.log(`ВРЕМЯ ${i} ${Date.now() - started}`);
		}
	});
	}
});
