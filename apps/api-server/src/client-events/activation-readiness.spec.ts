import { whatActivationNeeds } from './activation-readiness';

describe('what an invitation needs before it can be activated', () => {
  // 18:30 UTC is 01:30 the next day in Jakarta.
  const now = new Date('2027-05-01T18:30:00Z');
  const ready = {
    designLive: true,
    content: { partnerOneName: 'Rina', partnerTwoName: 'Bagas' },
    eventDate: new Date('2027-05-02T00:00:00Z'),
  };

  it('is nothing when it is ready, also on the day itself', () => {
    expect(whatActivationNeeds(ready, now)).toBeNull();
  });

  it.each([
    ['DESIGN', { designLive: false }],
    ['NAMES', { content: { partnerOneName: 'Rina' } }],
    ['DATE', { eventDate: new Date('2027-05-01T10:00:00Z') }],
  ])('%s', (code, over) => {
    expect(whatActivationNeeds({ ...ready, ...over }, now)).toMatchObject({
      code,
      message: expect.any(String) as string,
    });
  });
});
