import { derived } from 'svelte/store';
import { lang } from './i18n';

const strings = {
  en: {
    nav: 'Printing',
    title: 'Print labels', flags: 'Cable flags: {n}', tags: 'Stickers: {n}',
    centerMm: 'Flag centre, mm', centerHint: 'The blank middle that wraps around the cable, {min}–{max} mm.',
    printName: 'Print the name on stickers',
    preview: 'Show preview', previewing: 'Rendering…',
    strip: 'Strip {n} of {total} · {mm} mm', previewHint: 'This is exactly what prints. Cut along the dashed lines; the short dashes in a flag mark where the cable goes.',
    print: 'Print', change: 'Change', close: 'Close', retry: 'Print again', delete: 'Delete',
    retryUnknown: 'Check the tape first: part of it may have printed already.',
    statuses: { DRAFT: 'Draft', PENDING: 'Queued', CLAIMED: 'Agent took it', PRINTING: 'Printing', COMPLETED: 'Printed', FAILED: 'Not printed', UNKNOWN: 'Unknown' },
    errors: {
      agent_lost: 'The print agent went silent while printing.', printer_unreachable: 'The printer does not answer over Bluetooth.',
      printer_not_ready: 'The printer is not ready (tape, cover, battery).', print_failed: 'The printer reported an error.', interrupted: 'Printing was interrupted.',
    } as Record<string, string>,
    agentOnline: 'Print agent online: {name}', agentOffline: 'The print agent is not running. The job waits in the queue until you start it on the Mac.',
    invalidCenter: 'Enter {min}–{max} mm.', requestFailed: 'Something went wrong. Try again.', tooMany: 'At most {max} labels at a time.',
    printerTitle: 'Printer', jobsTitle: 'Jobs',
    agentsEmpty: 'No print agent yet. Start it on the Mac next to the printer: it shows a code to enter here.',
    pairLabel: 'Code from the agent', pair: 'Connect', pairError: 'Unknown or expired code.',
    online: 'Online', offline: 'Offline', lastSeen: 'last seen {when}', pending: 'Waiting for approval · code {code}',
    revoke: 'Disconnect agent', revokeConfirm: 'Disconnect {name}? It will need a new code to print again.',
    jobsEmpty: 'No jobs yet. Tick items in the inventory and press Print.',
    cols: { created: 'Created', labels: 'Labels', status: 'Status' },
    open: 'Open', deleteConfirm: 'Delete this job? Labels already printed stay on the gear.',
    selectAll: 'Select all', select: 'Select {code}', selected: 'Selected: {n}', printSelected: 'Print', clearSelection: 'Clear selection', printOne: 'Print label',
  },
  ru: {
    nav: 'Печать',
    title: 'Печать наклеек', flags: 'Флажки на кабели: {n}', tags: 'Наклейки: {n}',
    centerMm: 'Середина флажка, мм', centerHint: 'Пустая часть, которая оборачивается вокруг кабеля: {min}–{max} мм.',
    printName: 'Печатать название на наклейках',
    preview: 'Показать превью', previewing: 'Рисую…',
    strip: 'Полоса {n} из {total} · {mm} мм', previewHint: 'Ровно так и напечатается. Режьте по пунктиру; короткие черточки на флажке показывают, где кабель.',
    print: 'Печатать', change: 'Изменить', close: 'Закрыть', retry: 'Напечатать снова', delete: 'Удалить',
    retryUnknown: 'Сначала посмотрите на ленту: часть могла уже напечататься.',
    statuses: { DRAFT: 'Черновик', PENDING: 'В очереди', CLAIMED: 'Агент взял', PRINTING: 'Печатается', COMPLETED: 'Напечатано', FAILED: 'Не напечаталось', UNKNOWN: 'Неизвестно' },
    errors: {
      agent_lost: 'Агент печати пропал во время печати.', printer_unreachable: 'Принтер не отвечает по Bluetooth.',
      printer_not_ready: 'Принтер не готов (лента, крышка, батарея).', print_failed: 'Принтер сообщил об ошибке.', interrupted: 'Печать прервалась.',
    } as Record<string, string>,
    agentOnline: 'Агент печати на связи: {name}', agentOffline: 'Агент печати не запущен. Задание подождёт в очереди, пока вы не запустите его на Маке.',
    invalidCenter: 'Введите от {min} до {max} мм.', requestFailed: 'Что-то пошло не так. Попробуйте ещё раз.', tooMany: 'Не больше {max} наклеек за раз.',
    printerTitle: 'Принтер', jobsTitle: 'Задания',
    agentsEmpty: 'Агент печати ещё не подключён. Запустите его на Маке рядом с принтером: он покажет код, который нужно ввести здесь.',
    pairLabel: 'Код от агента', pair: 'Подключить', pairError: 'Код не найден или устарел.',
    online: 'На связи', offline: 'Не на связи', lastSeen: 'был {when}', pending: 'Ждёт подтверждения · код {code}',
    revoke: 'Отключить агента', revokeConfirm: 'Отключить «{name}»? Чтобы снова печатать, ему понадобится новый код.',
    jobsEmpty: 'Заданий пока нет. Отметьте вещи в инвентаре и нажмите «Напечатать».',
    cols: { created: 'Создано', labels: 'Наклейки', status: 'Статус' },
    open: 'Открыть', deleteConfirm: 'Удалить задание? Уже напечатанные наклейки останутся на вещах.',
    selectAll: 'Выбрать все', select: 'Выбрать {code}', selected: 'Выбрано: {n}', printSelected: 'Напечатать', clearSelection: 'Снять выбор', printOne: 'Напечатать наклейку',
  },
};

export const printText = derived(lang, $lang => strings[$lang]);
