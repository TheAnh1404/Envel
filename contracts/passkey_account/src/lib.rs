#![no_std]
//! Envel Layer 4: PasskeyAccountContract
//! Custom Soroban smart wallet overriding `__check_auth` with native `secp256r1`
//! WebAuthn/Passkey signature verification, 48-hour Guardian Recovery timelock,
//! and Fee-Bump gasless relayer compatibility.

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Bytes, BytesN, Env,
    Vec,
};

const GUARDIAN_TIMELOCK_SECONDS: u64 = 48 * 60 * 60; // 48 hours

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AccountError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidSignature = 3,
    NotGuardian = 4,
    RecoveryNotPending = 5,
    RecoveryTimelockActive = 6,
    NoRecoveryPending = 7,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WebAuthnSignature {
    /// Authenticator data bytes from WebAuthn assertion
    pub authenticator_data: Bytes,
    /// Client data JSON bytes from WebAuthn assertion
    pub client_data_json: Bytes,
    /// Compact 64-byte secp256r1 (r || s) ECDSA signature
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecoveryRequest {
    pub new_pubkey: BytesN<65>,
    pub initiated_by: Address,
    pub execute_after_timestamp: u64,
}

#[contracttype]
pub enum DataKey {
    OwnerPubkey,
    CredentialId,
    Guardians,
    PendingRecovery,
    Nonce,
}

#[contract]
pub struct PasskeyAccountContract;

#[contractimpl]
impl PasskeyAccountContract {
    pub fn __constructor(
        env: Env,
        secp256r1_pubkey: BytesN<65>,
        credential_id: Bytes,
        guardians: Vec<Address>,
    ) {
        env.storage()
            .instance()
            .set(&DataKey::OwnerPubkey, &secp256r1_pubkey);
        env.storage()
            .instance()
            .set(&DataKey::CredentialId, &credential_id);
        env.storage().instance().set(&DataKey::Guardians, &guardians);
        env.storage().instance().set(&DataKey::Nonce, &0u64);
    }

    /// Initiates a 48-hour timelocked social recovery to rotate a lost Passkey.
    pub fn initiate_recovery(
        env: Env,
        guardian: Address,
        new_pubkey: BytesN<65>,
    ) -> Result<RecoveryRequest, AccountError> {
        guardian.require_auth();
        let guardians: Vec<Address> = env
            .storage()
            .instance()
            .get(&DataKey::Guardians)
            .ok_or(AccountError::NotInitialized)?;
        if !guardians.contains(&guardian) {
            return Err(AccountError::NotGuardian);
        }

        let req = RecoveryRequest {
            new_pubkey,
            initiated_by: guardian.clone(),
            execute_after_timestamp: env.ledger().timestamp() + GUARDIAN_TIMELOCK_SECONDS,
        };
        env.storage()
            .instance()
            .set(&DataKey::PendingRecovery, &req);

        env.events().publish(
            (symbol_short!("rec_start"), guardian),
            req.execute_after_timestamp,
        );
        Ok(req)
    }

    /// Owner cancels a pending recovery if device is found during the 48h window.
    pub fn cancel_recovery(env: Env) -> Result<(), AccountError> {
        env.current_contract_address().require_auth();
        env.storage().instance().remove(&DataKey::PendingRecovery);
        env.events()
            .publish((symbol_short!("rec_stop"),), env.ledger().timestamp());
        Ok(())
    }

    /// Finalizes key rotation after the 48-hour timelock expires.
    pub fn finalize_recovery(env: Env) -> Result<(), AccountError> {
        let req: RecoveryRequest = env
            .storage()
            .instance()
            .get(&DataKey::PendingRecovery)
            .ok_or(AccountError::NoRecoveryPending)?;

        if env.ledger().timestamp() < req.execute_after_timestamp {
            return Err(AccountError::RecoveryTimelockActive);
        }

        env.storage()
            .instance()
            .set(&DataKey::OwnerPubkey, &req.new_pubkey);
        env.storage().instance().remove(&DataKey::PendingRecovery);

        env.events()
            .publish((symbol_short!("rec_done"),), env.ledger().timestamp());
        Ok(())
    }

    pub fn get_owner_pubkey(env: Env) -> Option<BytesN<65>> {
        env.storage().instance().get(&DataKey::OwnerPubkey)
    }

    pub fn get_pending_recovery(env: Env) -> Option<RecoveryRequest> {
        env.storage().instance().get(&DataKey::PendingRecovery)
    }
}

#[contractimpl]
impl CustomAccountInterface for PasskeyAccountContract {
    type Signature = WebAuthnSignature;
    type Error = AccountError;

    /// Verifies WebAuthn/Passkey secp256r1 ECDSA signature over sha256(authData || sha256(clientDataJSON)).
    /// Compatible with Stellar Fee-Bump transactions (relayer pays XLM gas; user signs payload).
    fn __check_auth(
        env: Env,
        _signature_payload: soroban_sdk::crypto::Hash<32>,
        signature: Self::Signature,
        _auth_contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        let owner_pubkey: BytesN<65> = env
            .storage()
            .instance()
            .get(&DataKey::OwnerPubkey)
            .ok_or(AccountError::NotInitialized)?;

        let client_data_hash = env.crypto().sha256(&signature.client_data_json);
        let mut message = Bytes::new(&env);
        message.append(&signature.authenticator_data);
        message.append(&Bytes::from_slice(&env, &client_data_hash.to_array()));
        let digest = env.crypto().sha256(&message);

        // Native Soroban Protocol 21+ secp256r1 host verification (panics on invalid sig)
        env.crypto()
            .secp256r1_verify(&owner_pubkey, &digest, &signature.signature);

        let nonce: u64 = env.storage().instance().get(&DataKey::Nonce).unwrap_or(0);
        env.storage().instance().set(&DataKey::Nonce, &(nonce + 1));

        Ok(())
    }
}
