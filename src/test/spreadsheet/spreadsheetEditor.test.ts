import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { renderSpreadsheetHtml, spreadsheetWebviewDir, type SpreadsheetDto } from '../../features/spreadsheet/spreadsheetHtml';
import { fixturePath } from '../fixtures/helpers/fixturePath';

suite('Редактор табличного документа', () => {
	for (let i = 1; i <= Number(process.env.REPEATS ?? '1'); i++) {
	test('повтор ' + i, async function () {
		this.timeout(90000);
		const started = Date.now();
		const { sheet, version } = JSON.parse(
			fs.readFileSync(fixturePath('spreadsheet', 'invoice.json'), 'utf8')
		) as { sheet: SpreadsheetDto; version: string };
		const dir = spreadsheetWebviewDir(path.resolve(fixturePath(), '../../..'));
		const html = renderSpreadsheetHtml(sheet, 'Накладная', 'test', dir, version);
		const scenario = fs.readFileSync(fixturePath('..', 'spreadsheet', 'editCells.js'), 'utf8');
		const panel = vscode.window.createWebviewPanel('testSpreadsheet', 'Накладная', vscode.ViewColumn.Active, { enableScripts: true });
		try {
			const selections: number[][] = [];
			const result = await new Promise<string>((resolve, reject) => {
				let rejected = false;
				panel.webview.onDidReceiveMessage((message) => {
					if (message.type === 'trace') {
						console.log('TRACE ' + message.text);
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
					`\nwindow.addEventListener('load', () => setTimeout(() => {\n${scenario}}));</script>`) : html.replace('</script>', () => '\n' + scenario + '</script>');
			});
			assert.deepEqual(selections, [[8, 1], [8, 5], [8, 1], [22, 1]]);
			assert.equal(result, 'Получатель\nтовара:');
		} finally {
			panel.dispose();
			console.log(`ВРЕМЯ ${i} ${Date.now() - started}`);
		}
	});
	}
});
