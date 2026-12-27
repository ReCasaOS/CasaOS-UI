// The progress of a file task, from the events the core sends about every 3 s (CasaOS#335).

// nextRate is the speed in bytes per second after a new sample, smoothed so one slow or fast
// event does not swing the remaining time; null until two samples moved forward.
export function nextRate(rate, prev, cur) {
	if (!prev || cur.at <= prev.at || cur.processed <= prev.processed)
		return rate
	const now = (cur.processed - prev.processed) / ((cur.at - prev.at) / 1000)
	return rate == null ? now : rate * 0.7 + now * 0.3
}

// remainingSeconds is the time left at that speed, null when it is not known.
export function remainingSeconds(rate, processed, total) {
	if (!rate || !(total > 0) || processed >= total)
		return null
	return (total - processed) / rate
}

// shortDuration says a remaining time in its largest unit: "~45 s", "~4 min", "~2 h".
export function shortDuration(seconds, t) {
	if (seconds < 60)
		return t('~{n} s', { n: Math.max(1, Math.round(seconds)) })
	if (seconds < 3600)
		return t('~{n} min', { n: Math.round(seconds / 60) })
	return t('~{n} h', { n: Math.round(seconds / 3600) })
}

// failureMessages are what the core's short codes of a failed task say (CasaOS#335); an
// unknown code says the operation failed.
export const failureMessages = {
	no_space: 'Not enough free space on the destination.',
	io_error: 'The disk answered a read or write error: check it for errors.',
	permission_denied: 'Access refused.',
	not_found: 'A file or folder was not found.',
	same_path: 'The destination is the source, or inside it.',
	mount_point: 'A disk is mounted inside it: it was left as it is.',
	not_regular: 'A special file (a device or a pipe) was left out.',
	outside_roots: 'It leads outside the folders you can reach.',
	broken_link: 'A link that points to nothing was left out: the rest was copied.',
	link_in_path: 'This path goes through a link that Files does not follow. Open the real folder instead.',
	encrypted: 'The archive needs a password: it is not extracted.',
	not_archive: 'This file is not an archive the box can extract.',
}

// skippedMessage says what an extraction left out (links, devices, names leading outside).
export function skippedMessage(count, t) {
	return t('{n} entries of the archive were left out: links, devices or names leading outside.', { n: count })
}
