import type { GroupPerson } from '@/data/groups'

/**
 * Mentions in a group's chat. A mention is written as "@" and the member's
 * handle, since a name has spaces and need not be unique; Postgres reads the
 * same shape to push a mention to a member who muted the chat
 * (`private.group_mentions`).
 */

/** How many members the mention list offers at once. */
const MENTION_ROWS = 5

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

/** The members a mention being typed could mean, by handle or by name. */
export function mentionChoices(members: GroupPerson[], query: string): GroupPerson[] {
  return members
    .filter(
      (member) =>
        // A member with no handle cannot be written as a mention.
        Boolean(member.handle) &&
        (member.handle.toLowerCase().startsWith(query) ||
          (member.name ?? '')
            .toLowerCase()
            .split(/\s+/)
            .some((word) => word.startsWith(query))),
    )
    .slice(0, MENTION_ROWS)
}

/** A handle as a mention may write it: what `group_mentions` matches in Postgres. */
export const MENTION = /(^|[^a-z0-9_.@])@([a-z0-9_.]*[a-z0-9_])/gi
