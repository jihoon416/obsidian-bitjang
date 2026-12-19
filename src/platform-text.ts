// Texts about the phone helper that read differently on iOS: the key with `.ios`.
import { Platform } from 'obsidian';
import { t, type MessageKey } from './i18n.ts';

type WithIosText = { [K in MessageKey]: `${K}.ios` extends MessageKey ? K : never }[MessageKey];

export function platformText(key: WithIosText): string {
	return t(Platform.isIosApp ? `${key}.ios` : key);
}
