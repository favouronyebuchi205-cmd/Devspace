import * as Contacts from "expo-contacts/legacy";

export type SabiContactMatch = { id: string; name: string; number: string };

export async function findContactPhone(query: string): Promise<SabiContactMatch[]> {
  const permission = await Contacts.requestPermissionsAsync();
  if (permission.status !== "granted") {
    throw new Error("Allow SABI to access contacts before asking it to find someone. You can still say a phone number directly.");
  }
  const result = await Contacts.getContactsAsync({
    fields: [Contacts.Fields.PhoneNumbers],
    name: query.trim().slice(0, 80),
    pageSize: 20,
  });
  return result.data.flatMap((contact) => {
    const name = contact.name?.trim() || [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim();
    const number = contact.phoneNumbers?.find((phone) => phone.number)?.number?.replace(/[ ()-]/g, "") ?? "";
    if (!name || !number || !/^\+?[0-9]{7,15}$/.test(number)) return [];
    return [{ id: contact.id, name, number }];
  });
}
