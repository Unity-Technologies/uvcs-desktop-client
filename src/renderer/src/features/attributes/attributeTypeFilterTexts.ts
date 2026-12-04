import type { AttributeType } from '@shared/domain/attribute';
import { userFilterTexts } from '../../lib/userName';

/** What an attribute's row shows, which the Attributes view's filter looks through: its name, comment and creator. */
export function attributeTypeFilterTexts(type: AttributeType): string[] {
  return [type.name, type.comment, ...userFilterTexts(type.owner)];
}
