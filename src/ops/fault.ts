/*---------------------------------------------------------------------------------------------
 *  EPO OPS fault bodies.
 *
 *  OPS answers a 4xx with a small XML document:
 *
 *    <fault xmlns="http://ops.epo.org">
 *      <code>SERVER.EntityNotFound</code>
 *      <message>No results found</message>
 *    </fault>
 *
 *  The body was put into the error message as it came, so a tool answered a
 *  404 with raw XML in `error.message`. This module reads the fault code and
 *  the fault message from the body. The XML itself never leaves this module:
 *  a body that is not an OPS fault (HTML from a proxy, for example) gives no
 *  code and no message.
 *--------------------------------------------------------------------------------------------*/

/** The two fields of an OPS fault body. Each is absent when the body does not have it. */
export interface OpsFault {
	code?: string;
	message?: string;
}

/** The longest fault message that goes into an error message. */
const FAULT_MESSAGE_MAX_CHARS = 200;

/** The text of the first `<name>` element, namespace prefix or not, without markup. */
function elementText(body: string, name: string): string | undefined {
	const match = new RegExp(`<(?:[\\w.-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}>`, 'i').exec(body);
	if (!match) return undefined;
	const text = match[1]
		.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, '&')
		// No angle bracket goes out, so the text can never read as markup.
		.replace(/[<>]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return text || undefined;
}

/** Read the code and the message of an OPS fault body. Not a fault body: an empty object. */
export function parseOpsFault(body: string): OpsFault {
	// Only a document with a <fault> element is an OPS fault. An HTML error page
	// can also have a <code> or a <message> element.
	if (!/<(?:[\w.-]+:)?fault[\s>]/i.test(body)) return {};
	const code = elementText(body, 'code');
	const message = elementText(body, 'message');
	return {
		// A fault code is a short token (SERVER.EntityNotFound, CLIENT.InvalidReference).
		...(code && /^[\w.-]{1,80}$/.test(code) ? { code } : {}),
		...(message ? { message: message.slice(0, FAULT_MESSAGE_MAX_CHARS) } : {}),
	};
}

/**
 * OPS answered a 4xx. The message keeps the historical `OPS error <status>`
 * start, then the fault code and the fault message when the body has them:
 * `OPS error 404: SERVER.EntityNotFound: No results found`. It never contains
 * the body.
 */
export class OpsFaultError extends Error {
	readonly faultCode?: string;
	readonly faultMessage?: string;

	constructor(readonly status: number, fault: OpsFault = {}) {
		const detail = [fault.code, fault.message].filter(Boolean).join(': ');
		super(detail ? `OPS error ${status}: ${detail}` : `OPS error ${status}`);
		this.name = 'OpsFaultError';
		this.faultCode = fault.code;
		this.faultMessage = fault.message;
	}
}
