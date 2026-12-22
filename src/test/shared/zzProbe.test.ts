import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { SyntaxCheckDiagnostics } from '../../features/diagnostics/syntaxCheckDiagnostics';
import { VRunnerManager } from '../../shared/vrunnerManager';

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(condition: () => boolean, limitMs: number): Promise<boolean> {
	const deadline = Date.now() + limitMs;
	while (!condition()) {
		if (Date.now() > deadline) {
			return false;
		}
		await pause(50);
	}
	return true;
}

function tempRoot(name: string): string {
	const base = path.join(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '', 'out');
	return fs.mkdtempSync(path.join(base, name));
}

suite('probe', function () {
	this.timeout(90_000);

	test('A: версия vrunner после удаления oscript_modules', async () => {
		const root = tempRoot('probe-a-');
		const metadata = path.join(root, 'oscript_modules', 'vanessa-runner', 'opm-metadata.xml');
		fs.mkdirSync(path.dirname(metadata), { recursive: true });
		fs.writeFileSync(metadata, '0');
		const vrunner = VRunnerManager.getInstance() as unknown as {
			refreshVRunnerVersion(root: string): Promise<void>;
			watchVRunnerInstallation(): vscode.Disposable;
		};
		const original = vrunner.refreshVRunnerVersion;
		let calls = 0;
		vrunner.refreshVRunnerVersion = async () => {
			calls++;
		};
		const watch = vrunner.watchVRunnerInstallation();
		try {
			for (let i = 1; i < 15 && calls === 0; i++) {
				fs.writeFileSync(metadata, String(i));
				await pause(2000);
			}
			assert.ok(calls > 0, 'контроль: правка файла не замечена');
			await pause(3000);
			calls = 0;
			fs.rmSync(metadata);
			assert.ok(await waitFor(() => calls > 0, 10_000), 'контроль: удаление одного файла не замечено');
			fs.writeFileSync(metadata, 'again');
			await pause(4000);
			calls = 0;
			fs.rmSync(path.join(root, 'oscript_modules'), { recursive: true });
			assert.ok(await waitFor(() => calls > 0, 15_000), 'НАХОДКА A: удаление oscript_modules не замечено');
		} finally {
			watch.dispose();
			vrunner.refreshVRunnerVersion = original;
			fs.rmSync(root, { recursive: true, force: true });
		}
	});

	test('B: диагностика синтаксического контроля после удаления build', async () => {
		const root = tempRoot('probe-b-');
		const report = path.join(root, 'build', 'syntax', 'junit.xml');
		const xml = (n: number): string =>
			`<?xml version="1.0" encoding="UTF-8"?><testsuites><testsuite name="s${n}"><testcase name="ОбщийМодуль.Демо.Модуль"><failure message="ошибка ${n}">ошибка ${n}</failure></testcase></testsuite></testsuites>`;
		fs.mkdirSync(path.dirname(report), { recursive: true });
		fs.writeFileSync(path.join(root, 'env.json'), '{}');
		fs.writeFileSync(report, xml(0));
		const none = (): vscode.Disposable => new vscode.Disposable(() => undefined);
		const vrunner = {
			getWorkspaceRoot: () => root,
			getActiveEnvFile: () => 'env.json',
			settingsLayerFiles: () => ['env.json'],
			readActiveSettings: async () => ({ settings: { 'syntax-check': { '--junitpath': 'build/syntax/junit.xml' } }, schema: 'v2' }),
			onDidChangeActiveEnvProfile: none,
			onDidChangeActiveEnvironment: none,
		} as unknown as VRunnerManager;
		const messages = (): string[] =>
			vscode.languages.getDiagnostics().flatMap(([uri, items]) => (uri.fsPath.includes('probe-b-') ? items.map((item) => item.message) : []));
		const diagnostics = new SyntaxCheckDiagnostics(vrunner);
		try {
			assert.ok(await waitFor(() => messages().length > 0, 10_000), 'контроль: диагностики нет');
			let seen = false;
			for (let i = 1; i < 15 && !seen; i++) {
				fs.writeFileSync(report, xml(i));
				seen = await waitFor(() => messages().some((text) => text.includes(`ошибка ${i}`)), 2000);
			}
			assert.ok(seen, 'контроль: перезапись отчёта не замечена');
			await pause(2000);
			fs.rmSync(path.join(root, 'build'), { recursive: true });
			assert.ok(await waitFor(() => messages().length === 0, 15_000), `НАХОДКА B: осталось ${messages().length}: ${messages().join('; ')}`);
		} finally {
			diagnostics.dispose();
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
