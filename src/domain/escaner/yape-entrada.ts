import type { IngestWallet } from './yape-payload.ts';
import { parseBbvaNotification } from './yape-bbva.ts';
import { parseYapeNotification } from './yape-parse.ts';
import type { ParsedYapeNotification, YapeNotificationText } from './yape-parse.ts';

/** Elige el parser según la billetera derivada de packageName. */
export function parseInboundNotification(
    wallet: IngestWallet,
    input: YapeNotificationText
): ParsedYapeNotification {
    if (wallet === "bbva") return parseBbvaNotification(input);
    return parseYapeNotification(input);
}
