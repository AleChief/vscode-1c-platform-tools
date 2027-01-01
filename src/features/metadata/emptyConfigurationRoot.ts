import * as fs from 'node:fs/promises';
import * as vscode from 'vscode';
import { projectRelativePath } from '../../commands/projectScope';
import { logger } from '../../shared/logger';
import { PROJECT_FILE } from '../../shared/projectLayout';
import { holdsOpenProject } from '../../shared/workspaceProjects';

const log = logger.scope('metadata');

/**
 * Можно ли создать пустую конфигурацию в каталоге: md-sparrow сначала удаляет всё его содержимое.
 *
 * Каталог, в котором лежит открытый проект, и корень любого проекта или репозитория Git
 * не очищаются, про другой непустой каталог спрашивается подтверждение.
 *
 * @param workspaceRoot - Корень проекта
 * @param cfRoot - Абсолютный путь каталога новой выгрузки
 * @returns true, если каталог пуст, ещё не создан или очистка подтверждена
 */
export async function confirmEmptyConfigurationRoot(workspaceRoot: string, cfRoot: string): Promise<boolean> {
	let entries: string[];
	try {
		entries = await fs.readdir(cfRoot);
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
			return true;
		}
		log.error(`не удалось прочитать каталог выгрузки ${cfRoot}: ${String(error)}`);
		void vscode.window.showErrorMessage('Не удалось прочитать каталог выгрузки.');
		return false;
	}
	if (entries.length === 0) {
		return true;
	}
	if (entries.includes('.git') || entries.includes(PROJECT_FILE) || await holdsOpenProject(cfRoot)) {
		log.warn(`конфигурация не создана, в каталоге лежит проект или репозиторий Git: ${cfRoot}`);
		void vscode.window.showWarningMessage('Выберите каталог без проекта или репозитория Git.');
		return false;
	}
	const answer = await vscode.window.showWarningMessage(
		`Удалить всё содержимое каталога «${projectRelativePath(workspaceRoot, cfRoot)}»?`,
		{ modal: true },
		'Удалить'
	);
	return answer === 'Удалить';
}
