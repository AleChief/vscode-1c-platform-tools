import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { projectLostToIbcmd } from '../../shared/ibcmdOutput';
import type { VRunnerIntent } from '../../shared/vrunnerCli';

suite('выгрузка через ibcmd в каталог проекта', () => {
	const ON = { settings: { vrunner: { ibcmd: true } }, env: {} };
	let root: string;

	const dump = (out: string): VRunnerIntent => ({ kind: 'cf.dumpIbToSrc', out });

	setup(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), 'ibcmd-output-'));
		fs.mkdirSync(path.join(root, 'src', 'cf'), { recursive: true });
	});

	teardown(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	test('все четыре команды с исходным кодом не получают корень проекта', () => {
		const intents: VRunnerIntent[] = [
			dump('.'),
			{ kind: 'cf.decompileFile', file: '1Cv8.cf', out: '.' },
			{ kind: 'cfe.dumpIbToSrc', extensionName: 'Расширение', out: '.' },
			{ kind: 'cfe.decompileCfeFile', file: 'a.cfe', extensionName: 'Расширение', out: '.' },
		];
		for (const intent of intents) {
			assert.strictEqual(projectLostToIbcmd([intent], root, ON), path.resolve(root), intent.kind);
		}
	});

	test('каталог над проектом и каталоги с packagedef и .git тоже под защитой', () => {
		for (const marker of ['packagedef', '.git']) {
			fs.mkdirSync(path.join(root, `с ${marker}`));
			fs.writeFileSync(path.join(root, `с ${marker}`, marker), '');
			assert.strictEqual(projectLostToIbcmd([dump(`с ${marker}`)], root, ON), path.join(root, `с ${marker}`));
		}
		assert.strictEqual(projectLostToIbcmd([dump('..')], root, ON), path.dirname(root));
	});

	test('отдельный каталог исходного кода и другие команды не затронуты', () => {
		assert.strictEqual(projectLostToIbcmd([dump('src/cf')], root, ON), undefined);
		assert.strictEqual(projectLostToIbcmd([{ kind: 'cf.unloadIbToCf', out: '.' }], root, ON), undefined);
	});

	suite('включён ли ibcmd', () => {
		const lost = (settings: Record<string, unknown>, env: NodeJS.ProcessEnv = {}) =>
			projectLostToIbcmd([dump('.')], root, { settings, env }) !== undefined;

		test('ключ берётся из файла настроек и из окружения', () => {
			assert.strictEqual(lost({}), false);
			assert.strictEqual(lost({ vrunner: { cf: { decompile: { ibcmd: true } } } }), true);
			assert.strictEqual(lost({ vrunner: { cfe: { ibcmd: true } } }), false);
			assert.strictEqual(lost({}, { VRUNNER_IBCMD: 'true' }), true);
			assert.strictEqual(lost({}, { VRUNNER_CF_IBCMD: 'true' }), true);
		});

		test('значения те же, что у vanessa-runner', () => {
			for (const value of [true, 1, '1', 'да', 'True ']) {
				assert.strictEqual(lost({ vrunner: { ibcmd: value } }), true, String(value));
				assert.strictEqual(lost({}, { VRUNNER_IBCMD: String(value) }), true, String(value));
			}
			for (const value of [false, 0, 'нет', '']) {
				assert.strictEqual(lost({ vrunner: { ibcmd: value } }), false, String(value));
			}
		});

		test('ключ команды сильнее общего, а при расхождении файла и окружения проект под защитой', () => {
			assert.strictEqual(lost({ vrunner: { ibcmd: true, cf: { decompile: { ibcmd: false } } } }), false);
			assert.strictEqual(lost({ vrunner: { ibcmd: true } }, { VRUNNER_CF_DECOMPILE_IBCMD: 'false' }), false);
			assert.strictEqual(lost({ vrunner: { cf: { decompile: { ibcmd: true } } } }, { VRUNNER_IBCMD: 'false' }), true);
			assert.strictEqual(lost({ vrunner: { ibcmd: true } }, { VRUNNER_IBCMD: 'false' }), true);
		});
	});
});
