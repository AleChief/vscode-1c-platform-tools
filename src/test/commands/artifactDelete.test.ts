import * as assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { mock } from 'node:test';
import * as vscode from 'vscode';
import { ArtifactCommands } from '../../commands/artifactCommands';
import { runWithProject } from '../../shared/workspaceProjects';

interface Removal {
	path: string;
	useTrash: boolean;
}

suite('удаление артефакта', () => {
	let root: string;
	let removed: Removal[];
	let failing: boolean[];
	let answers: Array<string | undefined>;
	let shown: Array<{ message: string; detail?: string }>;
	const window = vscode.window as { showWarningMessage: unknown; showErrorMessage: unknown };
	const { showWarningMessage, showErrorMessage } = window;

	class TestArtifactCommands extends ArtifactCommands {
		protected override async removeArtifact(uri: vscode.Uri, useTrash: boolean): Promise<void> {
			removed.push({ path: uri.fsPath, useTrash });
			if (failing.includes(useTrash)) {
				throw new Error(useTrash ? 'Корзины нет' : 'Файл занят');
			}
		}
	}

	const remove = (target: string) =>
		runWithProject(root, () => new TestArtifactCommands().delete(vscode.Uri.file(target)));

	setup(async () => {
		root = vscode.Uri.file(await fs.mkdtemp(path.join(os.tmpdir(), 'artifact-delete-'))).fsPath;
		await fs.mkdir(path.join(root, 'src', 'cf'), { recursive: true });
		removed = [];
		failing = [];
		answers = [];
		shown = [];
		window.showWarningMessage = async (message: string, options?: vscode.MessageOptions) => {
			shown.push({ message, detail: options?.detail });
			return answers.shift();
		};
		window.showErrorMessage = async (message: string) => {
			shown.push({ message });
			return undefined;
		};
	});

	teardown(async () => {
		mock.restoreAll();
		Object.assign(window, { showWarningMessage, showErrorMessage });
		await fs.rm(root, { recursive: true, force: true });
	});

	test('каталог переносится в корзину, вопрос называет путь', async () => {
		const target = path.join(root, 'src', 'cf');
		answers = ['Удалить'];
		await remove(target);
		assert.deepEqual(removed, [{ path: vscode.Uri.file(target).fsPath, useTrash: true }]);
		assert.deepEqual(shown, [{ message: 'Удалить «cf»?', detail: 'Каталог src/cf удаляется целиком.' }]);
	});

	test('без подтверждения ничего не удаляется', async () => {
		await remove(path.join(root, 'src', 'cf'));
		assert.deepEqual(removed, []);
	});

	test('каталог самого проекта не удаляется', async () => {
		answers = ['Удалить'];
		await remove(root);
		assert.deepEqual(removed, []);
		assert.deepEqual(shown.map((item) => item.message), [
			`В каталоге «${path.basename(root)}» лежит открытый проект. Из панели он не удаляется.`,
		]);
	});

	test('каталог с другой папкой окна внутри не удаляется', async () => {
		const target = path.join(root, 'src', 'cf');
		const nested = path.join(target, 'tools');
		mock.getter(vscode.workspace, 'workspaceFolders', () => [root, nested].map((dir, index) => ({
			uri: vscode.Uri.file(dir), name: path.basename(dir), index,
		})));
		answers = ['Удалить'];
		await remove(target);
		assert.deepEqual(removed, []);
		assert.equal(shown.length, 1);
	});

	test('без корзины окончательное удаление только после второго вопроса', async () => {
		const target = path.join(root, 'src', 'cf');
		failing = [true];
		answers = ['Удалить', undefined];
		await remove(target);
		assert.deepEqual(removed.map((item) => item.useTrash), [true]);

		removed = [];
		answers = ['Удалить', 'Удалить окончательно'];
		await remove(target);
		assert.deepEqual(removed.map((item) => item.useTrash), [true, false]);
	});

	test('ошибка окончательного удаления показывается', async () => {
		failing = [true, false];
		answers = ['Удалить', 'Удалить окончательно'];
		await remove(path.join(root, 'src', 'cf'));
		assert.equal(shown.at(-1)?.message, 'Не удалось удалить «cf»: Файл занят');
	});

	test('пункт «Удалить» есть только у артефактов', async () => {
		const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../../../package.json'), 'utf8')) as {
			contributes: { menus: Record<string, Array<{ command?: string; when?: string }>> };
		};
		const entry = manifest.contributes.menus['view/item/context']
			.find((item) => item.command === '1c-platform-tools.artifacts.delete');
		const pattern = /viewItem =~ \/(.+)\/$/.exec(entry?.when ?? '');
		assert.ok(pattern, entry?.when);
		const visible = new RegExp(pattern[1]);
		for (const row of ['artifactsConfigurationSource', 'artifactsExtensionBinary', 'artifactsPackageSource']) {
			assert.ok(visible.test(row), row);
		}
		for (const row of ['artifactsProject', 'artifactsSection', 'artifactsFolderGroup']) {
			assert.ok(!visible.test(row), row);
		}
	});
});
