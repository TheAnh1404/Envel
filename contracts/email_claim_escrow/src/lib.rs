#![no_std]
//! Envel Layer 4: EmailClaimEscrowContract
//! Zero-wallet onboarding escrow holding confidential payroll transfers for
//! employees who have not yet registered a Passkey wallet.
//! Locked by `sha256(email || ":" || salt)` and unlocked via Passkey registration.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Bytes, BytesN, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    EscrowNotFound = 1,
    AlreadyClaimed = 2,
    InvalidEmailPreimage = 3,
    EscrowAlreadyExists = 4,
    Expired = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowEntry {
    pub escrow_id: BytesN<32>,
    pub vault_address: Address,
    pub email_hash: BytesN<32>,
    pub commitment: BytesN<33>,
    pub recipient_ciphertext: BytesN<66>,
    pub auditor_ciphertext: BytesN<66>,
    pub claimed: bool,
    pub claimed_by: Option<Address>,
    pub expires_at: u64,
}

#[contracttype]
pub enum DataKey {
    Entry(BytesN<32>),
    TotalEscrowed,
    TotalClaimed,
}

#[contract]
pub struct EmailClaimEscrowContract;

#[contractimpl]
impl EmailClaimEscrowContract {
    /// Locks a confidential transfer inside escrow bound to `email_hash`.
    pub fn lock_escrow(
        env: Env,
        vault_address: Address,
        escrow_id: BytesN<32>,
        email_hash: BytesN<32>,
        commitment: BytesN<33>,
        recipient_ciphertext: BytesN<66>,
        auditor_ciphertext: BytesN<66>,
        ttl_seconds: u64,
    ) -> Result<EscrowEntry, EscrowError> {
        vault_address.require_auth();

        if env
            .storage()
            .persistent()
            .has(&DataKey::Entry(escrow_id.clone()))
        {
            return Err(EscrowError::EscrowAlreadyExists);
        }

        let entry = EscrowEntry {
            escrow_id: escrow_id.clone(),
            vault_address: vault_address.clone(),
            email_hash: email_hash.clone(),
            commitment,
            recipient_ciphertext,
            auditor_ciphertext,
            claimed: false,
            claimed_by: None,
            expires_at: env.ledger().timestamp() + ttl_seconds,
        };

        env.storage()
            .persistent()
            .set(&DataKey::Entry(escrow_id.clone()), &entry);

        let total: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalEscrowed)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalEscrowed, &(total + 1));

        env.events().publish(
            (symbol_short!("esc_lock"), escrow_id),
            (vault_address, email_hash),
        );

        Ok(entry)
    }

    /// Unlocks an escrowed confidential payment after verifying sha256(email_preimage) == email_hash.
    /// Typically submitted via the Layer 2 Fee-Bump Relayer (zero XLM gas for the employee!).
    pub fn claim_with_email_proof(
        env: Env,
        escrow_id: BytesN<32>,
        recipient_wallet: Address,
        email_salt_preimage: Bytes,
    ) -> Result<EscrowEntry, EscrowError> {
        recipient_wallet.require_auth();

        let mut entry: EscrowEntry = env
            .storage()
            .persistent()
            .get(&DataKey::Entry(escrow_id.clone()))
            .ok_or(EscrowError::EscrowNotFound)?;

        if entry.claimed {
            return Err(EscrowError::AlreadyClaimed);
        }
        if env.ledger().timestamp() > entry.expires_at {
            return Err(EscrowError::Expired);
        }

        let computed = env.crypto().sha256(&email_salt_preimage);
        if computed.to_array() != entry.email_hash.to_array() {
            return Err(EscrowError::InvalidEmailPreimage);
        }

        entry.claimed = true;
        entry.claimed_by = Some(recipient_wallet.clone());

        env.storage()
            .persistent()
            .set(&DataKey::Entry(escrow_id.clone()), &entry);

        let total_claimed: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalClaimed)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalClaimed, &(total_claimed + 1));

        env.events().publish(
            (symbol_short!("esc_claim"), escrow_id),
            (recipient_wallet, entry.commitment.clone()),
        );

        Ok(entry)
    }

    pub fn get_escrow(env: Env, escrow_id: BytesN<32>) -> Option<EscrowEntry> {
        env.storage().persistent().get(&DataKey::Entry(escrow_id))
    }

    pub fn stats(env: Env) -> (u64, u64) {
        let locked = env
            .storage()
            .instance()
            .get(&DataKey::TotalEscrowed)
            .unwrap_or(0);
        let claimed = env
            .storage()
            .instance()
            .get(&DataKey::TotalClaimed)
            .unwrap_or(0);
        (locked, claimed)
    }
}
