# NUZEK Wallet — product specification

## What already exists on the current web app

- `entry_credits` — spendable match/tournament credits
- `pending_credits` — winnings held during a confirmation window
- `prize_coins` — matured prizes, currently connected to a payout queue
- `style_points` — cosmetic-only practice rewards
- Append-only `ledger_entries` table with balance before/after
- Credit transfer by username on `main`
- Currency selector with NGN, USD, GBP, EUR, GHS and KES
- Indicative credit-to-currency display using fixed reference rates
- Notifications for credits sent/received and match results
- Profile inventory tab showing balances, free avatars and recent transactions

## Gaps and conflicts

1. No real-money top-up or payment-provider integration exists.
2. No cosmetic store, pricing, ownership or reward-spending flow exists.
3. Current transfers debit `entry_credits` and then `pending_credits`; pending winnings should not be shareable.
4. Current transfer writes the sender debit, pending debit and receiver credit in separate transactions, so a failure can leave the system inconsistent.
5. `prize_coins` are currently described as withdrawable/payout-ready, which conflicts with the new rule that rewards cannot be withdrawn or converted.
6. Avatars are all free; there is no purchase/ownership model for costumes or profile designs.
7. The ledger has no filters, top-up status, transfer status or export.
8. Currency equivalence is display-only and uses fixed rates; checkout must use provider-captured fiat amounts instead.

---

# Proposed wallet structure

## 1. Total credits — primary balance

The largest number on the page.

- **Total credits** = available credits + pending credits
- Show the selected-currency equivalent directly underneath
- Label it `Indicative value` because credits have no cash value
- Currency selector directly beside or below the equivalent
- Breakdown:
  - Available credits
  - Pending credits

## 2. Gaming credits

Gaming credits are the only balance that can be:

- Bought with real money
- Used for match and tournament entry
- Sent to another registered player

They cannot be withdrawn for cash.

## 3. Rewards

Rewards are a separate currency from gaming credits.

Rewards can be:

- Earned from practice, achievements, events and promotions
- Spent on costumes, avatars, profile themes, name effects and web designs

Rewards cannot be:

- Shared with friends
- Withdrawn
- Converted into gaming credits
- Used for match entry

## 4. Top up

Primary action: **Top up**.

Top-up flow:

1. Player chooses a credit package or custom amount.
2. Server creates a payment order with a fixed fiat amount and credit amount.
3. Player pays through Paystack, Flutterwave or another supported provider.
4. Provider webhook verifies the payment.
5. Server credits the wallet once, idempotently.
6. Ledger records the top-up and notification is sent.

Never credit a wallet from browser success alone.

## 5. Send credits

Secondary action: **Send credits**.

Transfer rules:

- Registered users only
- No guest or bot accounts
- No self-transfer
- Available gaming credits only
- Pending credits and rewards are never transferable
- Optional daily/monthly transfer limits
- Confirmation screen before sending
- Sender debit, receiver credit and both ledger rows commit in one database transaction
- Unique idempotency reference prevents duplicate transfers

## 6. Rewards store

Action: **Browse store**.

Store categories:

- Avatars and costumes
- Profile themes
- Name colours and effects
- Player-card designs
- Emotes and cosmetic badges

Each item shows:

- Preview
- Reward price
- Owned / equipped state
- `Rewards only` label

Purchasing rewards must be atomic and append a ledger entry.

## 7. Transaction history

Tabs:

- All
- Credits
- Rewards
- Top-ups
- Transfers

Each row shows:

- Icon
- Title and description
- Account/currency
- Amount
- Status
- Date and time
- Reference ID

Statuses:

- Completed
- Pending
- Failed
- Reversed

Include search, date range and CSV export.

## 8. Currency equivalence

- Player can choose NGN, USD, GBP, EUR, GHS or KES
- Selection persists in the account or cookie
- Equivalent appears beneath total credits
- Label as `Indicative value`
- Display rates are not checkout rates
- Checkout amounts are captured and stored in the payment provider’s currency

---

# Recommended data model

## wallets

- `credit_balance` — available gaming credits
- `pending_credit_balance` — pending gaming credits
- `reward_balance` — cosmetic-only rewards

## ledger_entries

- `account` — `credits` or `rewards`
- `type` — `topup`, `transfer_in`, `transfer_out`, `match_entry`, `match_prize`, `reward_earned`, `cosmetic_purchase`, `adjustment`
- `amount`
- `direction`
- `status`
- `reference`
- `metadata_json`
- `balance_before`
- `balance_after`
- `created_at`

## payment_orders

- `id`
- `user_id`
- `provider`
- `provider_reference`
- `fiat_amount`
- `fiat_currency`
- `credit_amount`
- `status`
- `created_at`
- `paid_at`

## credit_transfers

- `id`
- `from_user_id`
- `to_user_id`
- `amount`
- `status`
- `reference`
- `created_at`

## cosmetics

- `id`
- `slug`
- `name`
- `type`
- `reward_price`
- `image_url`
- `is_active`

## user_cosmetics

- `user_id`
- `cosmetic_id`
- `acquired_at`
- `equipped`

---

# Non-negotiable rules

- No client can set a balance directly.
- Rewards never enter the transferable credit pool.
- Pending credits are not shareable.
- Payment webhooks are verified and idempotent.
- Every balance change has a ledger entry.
- Transfers are atomic across both users.
- Top-ups, transfers and purchases have unique references.
- Failed payments never credit the wallet.
- Currency equivalence is display-only.
- Rewards have no cash value and no withdrawal path.
- All amounts and statuses are validated on the server.

---

# Wallet page hierarchy

1. Total credits + currency equivalent
2. Top up and Send credits actions
3. Available / pending breakdown
4. Rewards balance + Browse store
5. Transaction history with filters
6. Payment and security information

The wallet should feel like a secure game account dashboard—not a cash wallet, crypto exchange or banking app.
