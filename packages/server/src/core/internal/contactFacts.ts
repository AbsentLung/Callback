import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { locationAncestors, locations, users } from '../../db/schema/index.js';

export type ContactKind =
  | 'fullName' | 'firstName' | 'lastName' | 'email' | 'phone' | 'linkedin' | 'github' | 'location' | 'postalCode'
  // Personal, but not stored: only an exact saved answer, else Needs you.
  | 'preferredName';

export type Contact = {
  fullName: string; email: string; phone: string | null; linkedinUrl: string | null; githubUrl: string | null;
  postalCode: string | null; location: string | null;
};

// Anchored shapes: a form label like "Email" or a short "What is your …" question, not any mention.
const shapes: [ContactKind, RegExp][] = [
  ['preferredName', /\bpreferred (first )?name\b|\bnickname\b/],
  ['firstName', /^(legal )?first name$|^given name$|^what is your (legal )?first name$/],
  ['lastName', /^(legal )?(last name|surname|family name)$|^what is your (legal )?last name$/],
  ['fullName', /^(your )?(full |legal )?name$|^what is your (full |legal )?name$/],
  ['email', /^(your )?e ?mail( address)?$|^what is your e ?mail( address)?$/],
  ['phone', /^(your )?(phone|mobile|cell)( phone)?( number)?$|^what is your (phone|mobile|cell)( phone)? number$/],
  ['linkedin', /^(your )?linkedin( profile)?( url| link)?$|\blinkedin (profile )?(url|link)\b/],
  ['github', /^(your )?github( profile)?( url| link)?$|\bgithub (profile )?(url|link)\b/],
  ['postalCode', /^(your )?(zip|postal)( code)?$|^what is your (zip|postal) code$/],
  ['location', /^(current )?(location|city)( city)?$|^city (and|or) state$|^where are you (currently )?(located|based)$|^what city do you live in$/],
];

const words = (text: string) =>
  text.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function contactKind(question: string): ContactKind | null {
  const text = words(question);
  return shapes.find(([, re]) => re.test(text))?.[0] ?? null;
}

// "Brooklyn, New York": the place plus its state, or its country when it has no state.
async function placeName(db: Db, locationId: number | null): Promise<string | null> {
  if (locationId === null) return null;
  const [place] = await db.select().from(locations).where(eq(locations.id, locationId));
  if (!place) return null;
  const [above] = await db
    .select({ name: locations.name })
    .from(locationAncestors)
    .innerJoin(locations, eq(locations.id, locationAncestors.ancestorId))
    .where(and(
      eq(locationAncestors.descendantId, locationId), gt(locationAncestors.depth, 0),
      inArray(locations.kind, ['state', 'country']),
    ))
    .orderBy(asc(locationAncestors.depth))
    .limit(1);
  return place.kind === 'state' || place.kind === 'country' || !above ? place.name : `${place.name}, ${above.name}`;
}

export async function loadContact(db: Db, userId: number): Promise<Contact | null> {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) return null;
  return {
    fullName: u.fullName, email: u.email, phone: u.phone, linkedinUrl: u.linkedinUrl, githubUrl: u.githubUrl,
    postalCode: u.postalCode, location: await placeName(db, u.homeLocationId),
  };
}

// First name = first word of fullName, last name = the rest; null if fullName is one word.
function nameParts(fullName: string): [string, string | null] {
  const [first, ...rest] = fullName.trim().split(/\s+/);
  return [first ?? '', rest.length ? rest.join(' ') : null];
}

// The stored value, or null when unset; contact fields are free text, so a select or radio gets null.
export function answerFromContact(kind: ContactKind, contact: Contact | null, options?: string[]): string | null {
  if (!contact || options?.length) return null;
  const value = (() => {
    switch (kind) {
      case 'fullName': return contact.fullName;
      case 'firstName': return nameParts(contact.fullName)[0];
      case 'lastName': return nameParts(contact.fullName)[1];
      case 'email': return contact.email;
      case 'phone': return contact.phone;
      case 'linkedin': return contact.linkedinUrl;
      case 'github': return contact.githubUrl;
      case 'postalCode': return contact.postalCode;
      case 'location': return contact.location;
      case 'preferredName': return null;
    }
  })();
  return value?.trim() ? value.trim() : null;
}
