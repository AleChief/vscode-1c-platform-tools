import * as assert from 'node:assert';
import * as fs from 'node:fs';
import { mock } from 'node:test';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { BaseCommand } from '../../commands/baseCommand';
import type { CommandExecutionOptions } from '../../shared/commandExecutionTypes';
import type { VRunnerIntent } from '../../shared/vrunnerCli';
import { VRunnerManager } from '../../shared/vrunnerManager';

class TestCommand extends BaseCommand {
	public started = 0;

	public async start(intent: VRunnerIntent, opts?: CommandExecutionOptions): Promise<boolean> {
		const before = this.started;
		await this.runIntent(intent, opts, 'Проверка');
		return this.started > before;
	}

	protected override async settingsGate(): Promise<undefined> {
		return undefined;
	}

	protected override async openInfobaseWindow(): Promise<Record<string, never>> {
		return {};
	}

	protected override async runVRunner(): Promise<void> {
		this.started++;
	}
}

suite('замена информационной базы', () => {
	const init: VRunnerIntent = { kind: 'infobase.init' };
	const command = new TestCommand();
	let root: string;
	let baseDir: string;
	let profile: string;
	let planned: string | undefined;
	let answer: string | undefined;
	let asked: (vscode.MessageOptions & { message: string })[];

	setup(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-replace-'));
		baseDir = path.join(root, 'build', 'ib');
		fs.mkdirSync(baseDir, { recursive: true });
		fs.writeFileSync(path.join(baseDir, '1Cv8.1CD'), '');
		profile = '/F./build/ib';
		planned = undefined;
		answer = undefined;
		asked = [];
		const manager = VRunnerManager.getInstance();
		mock.method(manager, 'getWorkspaceRoot', () => root);
		mock.method(manager, 'getIbConnectionValue', async () => profile);
		mock.method(manager, 'planIntentSteps', async () => ({
			steps: [['infobase', 'init', ...(planned ? ['--ibconnection', planned] : [])]],
			intentEnds: [1],
			notices: [],
		}));
		mock.method(vscode.window, 'showWarningMessage', async (message: string, options: vscode.MessageOptions) => {
			asked.push({ message, ...options });
			return answer;
		});
	});

	teardown(() => {
		mock.restoreAll();
		fs.rmSync(root, { recursive: true, force: true });
	});

	test('существующая файловая база создаётся заново только после согласия', async () => {
		for (const connection of ['/F./build/ib', '/F ./build/ib', '/f"./build/ib"', './build/ib', baseDir, '/F./build/ib /NАдмин /Pсекрет']) {
			profile = connection;
			answer = undefined;
			assert.strictEqual(await command.start(init), false, connection);
			assert.strictEqual(asked.at(-1)?.modal, true);
			assert.strictEqual(asked.at(-1)?.detail, `База: ${baseDir}`);
			answer = 'Удалить и создать';
			assert.strictEqual(await command.start(init), true, connection);
		}
	});

	test('вопрос называет базу из плана команды, а не из профиля', async () => {
		profile = '/F./build/ib-dev';
		planned = '/F./build/ib';

		assert.strictEqual(await command.start(init), false);
		assert.strictEqual(asked[0].detail, `База: ${baseDir}`);
	});

	test('кнопка дерева передаёт свой элемент и тоже получает вопрос', async () => {
		const item = new vscode.TreeItem('Создать пустую ИБ') as unknown as CommandExecutionOptions;

		assert.strictEqual(await command.start(init, item), false);
		assert.strictEqual(asked.length, 1);
	});

	test('новая файловая база и серверная база вопроса при создании не требуют', async () => {
		for (const connection of ['/F./build/new', '/Sserver\\base', '/sserver\\base']) {
			profile = connection;
			assert.strictEqual(await command.start(init), true, connection);
		}
		assert.deepStrictEqual(asked, []);
	});

	test('агент и пайплайн не останавливаются', async () => {
		for (const opts of [{ wait: true }, { wait: false }, {}]) {
			assert.strictEqual(await command.start(init, opts), true);
		}
		assert.deepStrictEqual(asked, []);
	});

	test('загрузка из dt называет базу без пароля и файл и ждёт согласия', async () => {
		const restore: VRunnerIntent = { kind: 'infobase.restoreDt', file: 'build/dt/копия.dt' };
		profile = '/Sserver\\base /NАдмин /Pсекрет';

		assert.strictEqual(await command.start(restore), false);
		assert.strictEqual(asked[0].detail, `База: /Sserver\\base\nФайл: ${path.join(root, 'build', 'dt', 'копия.dt')}`);
		answer = 'Восстановить';
		assert.strictEqual(await command.start(restore), true);
	});
});
