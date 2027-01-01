import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyClientCustomizationToFixture, extractInitialCustomizationState } from '../customizer/template-customizer';
import { buildPackageDemoFixture } from './package-demo-fixture';

const template = { themeCode: 'GENERIC', config: {} };

describe('public demo of a studio design', () => {
  it('puts the whole sample wedding on the given day', () => {
    const { event } = buildPackageDemoFixture(template, '2031-05-04');
    const rows = (event.content as { ceremonies: { startDateTime: string; endDateTime: string }[] }).ceremonies;
    assert.deepEqual(
      rows.map(({ startDateTime, endDateTime }) => [startDateTime, endDateTime]),
      [
        ['2031-05-04T08:00', '2031-05-04T10:00'],
        ['2031-05-04T11:00', '2031-05-04T14:00'],
      ],
    );
    assert.equal(event.eventDate.slice(0, 10), '2031-05-04');
  });

  it('counts down to a day that is still to come', () => {
    const fixture = buildPackageDemoFixture(template);
    const shown = applyClientCustomizationToFixture(fixture, extractInitialCustomizationState(fixture));
    assert.ok(Date.parse(shown.event.eventDate) > Date.now(), shown.event.eventDate);
  });

  it('shows an open RSVP form', () => {
    assert.equal(buildPackageDemoFixture(template).rsvp?.canRespond, true);
  });
});
