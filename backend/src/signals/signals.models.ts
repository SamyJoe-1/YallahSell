import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { SIGNAL_SECTIONS, type SignalSection } from './signals.types';

/**
 * The section vocabulary, as a GraphQL enum.
 *
 * An enum and not a String, and this is the whole security story of the dismiss
 * mutation: `section` is the one caller-supplied value that reaches a SQL
 * statement, and an enum means a value outside the vocabulary is rejected by
 * the schema before any resolver runs. Validating it by hand inside the service
 * would work exactly until somebody adds a second entry point and forgets.
 *
 * Built from SIGNAL_SECTIONS rather than written out again, so the enum cannot
 * drift from the table the service reads.
 */
export const SignalSectionEnum = Object.fromEntries(
  SIGNAL_SECTIONS.map((s) => [s, s]),
) as Record<SignalSection, SignalSection>;

registerEnumType(SignalSectionEnum, {
  name: 'SignalSection',
  description:
    'A dashboard section that carries a "new arrivals" counter. Closed vocabulary.',
});

@ObjectType('SectionBadge', {
  description:
    'One section counter. Absent from the list entirely when the viewer lacks the audience permission — absent means "not yours", zero means "nothing new".',
})
export class SectionBadgeModel {
  @Field(() => SignalSectionEnum)
  section!: SignalSection;

  @Field(() => Int, {
    description:
      'Arrivals from outside the staff in the last 48h that this viewer has not acknowledged. Capped — see `capped`.',
  })
  count!: number;

  @Field(() => Boolean, {
    description:
      'True at the ceiling, so the client renders "99+" without needing to know the cap.',
  })
  capped!: boolean;
}
