import { LandingMarket } from './landing.models';
import { LandingService } from './landing.service';

type Visible = (owner: bigint, market: LandingMarket) => unknown;
const visibleTo = (LandingService as unknown as { visibleTo: Visible }).visibleTo;

describe('store picker: hidden products', () => {
  it('drop-shipping shows a hidden product to its owner only', () => {
    expect(visibleTo(7n, LandingMarket.dropshipping)).toEqual({
      AND: [{ OR: [{ availability: true }, { ownerSellerId: 7n }] }],
    });
  });

  it("wholesale is already scoped to the merchant's own SKUs", () => {
    expect(visibleTo(7n, LandingMarket.wholesale)).toEqual({});
  });
});
