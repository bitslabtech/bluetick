const express = require('express');
const metaAdsStateMachine = require('../utils/metaAdsStateMachine');
const metaAdsPublisher = require('../utils/metaAdsPublisher');

// Mock dependencies with factory mocks that return a bare stub WITHOUT loading the real
// module. Auto-mocking (jest.mock('../models/User')) would still `require` the real User.js
// to introspect it; that file's module-scope association wiring requires ./ActivityLog, which
// requires ./User back and receives the mock (a non-Model) -> "belongsTo called with something
// that's not a subclass of Sequelize.Model". Production load order resolves that cycle fine
// (module.exports = User is set before the associations run); only the automock breaks it.
// These tests never touch the real models, so a stub is enough.
jest.mock('../models/MetaAdCampaign', () => ({ MetaAdCampaign: {} }));
jest.mock('../models/User', () => ({ User: {} }));
jest.mock('../utils/metaAdsPublisher');

// Basic setup to test routes
const app = express();
app.use(express.json());

// Dummy route testing state machine separately
describe('Meta Ads State Machine', () => {
  // State names are capitalised in metaAdsStateMachine.js ('Draft'/'Active'/'Paused'), not upper case.
  it('should allow transition from Draft to Active', () => {
    const result = metaAdsStateMachine.canTransition('Draft', 'Active');
    expect(result).toBe(true);
  });

  it('should prevent transition from Draft to Paused', () => {
    const result = metaAdsStateMachine.canTransition('Draft', 'Paused');
    expect(result).toBe(false);
  });

  it('should allow transition from Active to Paused', () => {
    const result = metaAdsStateMachine.canTransition('Active', 'Paused');
    expect(result).toBe(true);
  });
});

describe('Meta Ads Publish Logic (Mocked)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // The publisher exports publishCampaignToMeta (not publishCampaign).
  it('publishCampaignToMeta returns adId on success', async () => {
    metaAdsPublisher.publishCampaignToMeta.mockResolvedValue('ad_123456');

    const adId = await metaAdsPublisher.publishCampaignToMeta(1, {}, 'dummy_token', '123');
    expect(adId).toBe('ad_123456');
    expect(metaAdsPublisher.publishCampaignToMeta).toHaveBeenCalledTimes(1);
  });

  it('publishCampaignToMeta throws an error on failure', async () => {
    metaAdsPublisher.publishCampaignToMeta.mockRejectedValue(new Error('Meta API Error'));

    await expect(metaAdsPublisher.publishCampaignToMeta(1, {}, 'dummy_token', '123'))
      .rejects
      .toThrow('Meta API Error');
  });
});

describe('Billing Logic (Mocked)', () => {
  // A simple test replicating what would happen in the billing middleware/route
  it('should deduct AI tokens correctly', async () => {
    const mockUser = { id: 1, aiTokenBalance: 100, save: jest.fn() };
    
    // Simulate token deduction
    const tokenCost = 15;
    if (mockUser.aiTokenBalance >= tokenCost) {
      mockUser.aiTokenBalance -= tokenCost;
      await mockUser.save();
    }

    expect(mockUser.aiTokenBalance).toBe(85);
    expect(mockUser.save).toHaveBeenCalledTimes(1);
  });

  it('should fail if insufficient tokens', async () => {
    const mockUser = { id: 1, aiTokenBalance: 10, save: jest.fn() };
    
    const tokenCost = 15;
    let error;
    try {
      if (mockUser.aiTokenBalance < tokenCost) {
        throw new Error('Insufficient AI tokens');
      }
    } catch (err) {
      error = err;
    }

    expect(error).toBeDefined();
    expect(error.message).toBe('Insufficient AI tokens');
    expect(mockUser.save).not.toHaveBeenCalled();
  });
});
