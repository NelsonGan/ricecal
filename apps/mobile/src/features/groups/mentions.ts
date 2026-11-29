import type { GroupPerson } from '@/data/groups'

/**
 * Mentions in a group's chat. A mention is written as "@" and the member's
 * handle, since a name has spaces and need not be unique; Postgres reads the
 * same shape to push a mention to a member who muted the chat
 * (`private.group_mentions`).
 */

/**
 * "@all" mentions everyone in the group, as WhatsApp's does; Postgres pushes
 * it to every member, the chat muted or not (`group_message_push_targets`).
 */
export const MENTION_ALL = 'all'

/**
 * The "@" being typed just before the caret, if any: what follows it so far,
 * and where it starts. Only at the start of the text or after a space, so an
 * address in the middle of a word is left alone.
 */
export function mentionQuery(text: string, caret: number): { query: string; start: number } | null {
  const match = /(^|\s)@([a-z0-9_.]*)$/i.exec(text.slice(0, caret))
  if (!match) return null
  return { query: match[2].toLowerCase(), start: match.index + match[1].length }
}

/** The members a mention being typed could mean, by handle or by name, all of them (a group holds twenty). */
export function mentionChoices(members: GroupPerson[], query: string): GroupPerson[] {
  return members.filter(
    (member) =>
      // A member with no handle cannot be written as a mention.
      Boolean(member.handle) &&
      (member.handle.toLowerCase().startsWith(query) ||
        (member.name ?? '')
          .toLowerCase()
          .split(/\s+/)
          .some((word) => word.startsWith(query))),
  )
}

/** "@" and what could be a handle after it, not inside a word. */
export const MENTION = /(^|[^a-z0-9_.@])@([a-z0-9_.]+)/gi

/**
 * The member a run of handle characters names, as `group_mentions` reads it:
 * the whole run when a member holds it (a handle may end in a full stop),
 * otherwise the run less the full stops that end a sentence. Null when it
 * names nobody in the group.
 */
export function mentionedHandle(run: string, handles: ReadonlySet<string>): string | null {
  const whole = run.toLowerCase()
  if (handles.has(whole)) return whole
  const trimmed = whole.replace(/\.+$/, '')
  return trimmed !== whole && handles.has(trimmed) ? trimmed : null
}
