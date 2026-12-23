/**
 * Выгрузка и разборка в исходный код через ibcmd.
 *
 * vanessa-runner 3 с ibcmd перед выгрузкой удаляет каталог назначения целиком,
 * поэтому каталог, в котором лежит проект, ему передавать нельзя.
 * @module ibcmdOutput
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { envName } from './ovmPaths';
import { hasProjectFile, sameOrUnder } from './projectLayout';
import type { VRunnerIntent } from './vrunnerCli';
import { jsonProperty } from './vrunnerSettings';

/** Настройки, с которыми запустится vanessa-runner. */
export interface RunnerSettings {
	readonly settings: Record<string, unknown>;
	readonly env: NodeJS.ProcessEnv;
}

/** Каталог, в который команда пишет исходный код, и раздел её настроек. */
function sourceOutput(intent: VRunnerIntent): { out: string; section: 'cf' | 'cfe' } | undefined {
	switch (intent.kind) {
		case 'cf.dumpIbToSrc':
		case 'cf.decompileFile':
			return { out: intent.out, section: 'cf' };
		case 'cfe.dumpIbToSrc':
		case 'cfe.decompileCfeFile':
			return { out: intent.out, section: 'cfe' };
		default:
			return undefined;
	}
}

/** Значения, которыми vanessa-runner включает флаг. */
const FLAG_ON: ReadonlySet<string> = new Set(['true', '1', 'да']);

/**
 * Включён ли ibcmd для `cf decompile` или `cfe decompile`.
 *
 * vanessa-runner берёт ключ самого частного уровня: команда, группа, общий. Ключ
 * задаётся в файле настроек или переменной `VRUNNER_…_IBCMD`. Если на одном уровне
 * они расходятся, ibcmd считается включённым: пропустить удаление проекта опаснее.
 */
function usesIbcmd(section: 'cf' | 'cfe', { settings, env }: RunnerSettings): boolean {
	for (const level of [[section, 'decompile'], [section], []]) {
		const fromFile = jsonProperty(level.reduce(jsonProperty, settings['vrunner']), 'ibcmd');
		const fromEnv = env[envName(env, ['VRUNNER', ...level, 'IBCMD'].join('_').toUpperCase())];
		const values = [fromFile, fromEnv]
			.map((value) => String(value ?? '').trim().toLowerCase())
			.filter((value) => value !== '');
		if (values.length > 0) {
			return values.some((value) => FLAG_ON.has(value));
		}
	}
	return false;
}

/**
 * Каталог, который vanessa-runner 3 очистит перед выгрузкой или разборкой.
 *
 * @param intent - Что собирались запустить
 * @param root - Корень проекта
 * @param runner - Настройки запуска
 * @returns Абсолютный путь или undefined, если ibcmd выключен или команда не пишет исходный код
 */
export function clearedByIbcmd(intent: VRunnerIntent, root: string, runner: RunnerSettings): string | undefined {
	const output = sourceOutput(intent);
	return output !== undefined && usesIbcmd(output.section, runner) ? path.resolve(root, output.out) : undefined;
}

/**
 * Каталог с проектом, который vanessa-runner 3 удалил бы перед выгрузкой.
 *
 * @param intents - Что собирались запустить
 * @param root - Корень проекта
 * @param runner - Настройки запуска
 * @returns Абсолютный путь или undefined, если проекту ничего не грозит
 */
export function projectLostToIbcmd(
	intents: readonly VRunnerIntent[],
	root: string,
	runner: RunnerSettings
): string | undefined {
	return intents
		.map((intent) => clearedByIbcmd(intent, root, runner))
		.find((directory) => directory !== undefined && (
			sameOrUnder(root, directory) || hasProjectFile(directory) || fs.existsSync(path.join(directory, '.git'))
		));
}
