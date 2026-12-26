#![no_std]
//! Envel Layer 4: WorkspaceFactoryContract
//! Deploys an isolated PayrollVaultContract per enterprise tenant using
//! deterministic salt-based Soroban deployer (`deploy_v2`).

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, BytesN, Env,
    Symbol, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum FactoryError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    WorkspaceAlreadyExists = 3,
    Unauthorized = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceRecord {
    pub workspace_slug: Symbol,
    pub vault_address: Address,
    pub owner: Address,
    pub auditor_pubkey: BytesN<33>,
    pub multisig_threshold: u32,
    pub deployed_ledger: u32,
}

#[contracttype]
pub enum DataKey {
    Admin,
    VaultWasmHash,
    UsdcToken,
    EscrowContract,
    Workspace(Symbol),
    WorkspaceCount,
    WorkspaceAt(u32),
}

#[contract]
pub struct WorkspaceFactoryContract;

#[contractimpl]
impl WorkspaceFactoryContract {
    /// Initializes the multi-tenant factory with the PayrollVault WASM hash and global addresses.
    pub fn initialize(
        env: Env,
        admin: Address,
        vault_wasm_hash: BytesN<32>,
        usdc_token: Address,
        escrow_contract: Address,
    ) -> Result<(), FactoryError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(FactoryError::AlreadyInitialized);
        }
        admin.require_auth();

        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::VaultWasmHash, &vault_wasm_hash);
        env.storage()
            .instance()
            .set(&DataKey::UsdcToken, &usdc_token);
        env.storage()
            .instance()
            .set(&DataKey::EscrowContract, &escrow_contract);
        env.storage().instance().set(&DataKey::WorkspaceCount, &0u32);
        Ok(())
    }

    /// Updates the PayrollVault WASM hash for future tenant deployments.
    pub fn upgrade_vault_wasm(
        env: Env,
        new_wasm_hash: BytesN<32>,
    ) -> Result<(), FactoryError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(FactoryError::NotInitialized)?;
        admin.require_auth();
        env.storage()
            .instance()
            .set(&DataKey::VaultWasmHash, &new_wasm_hash);
        Ok(())
    }

    /// Deploys a sandboxed, non-custodial PayrollVaultContract for a single enterprise workspace.
    /// Deterministic salt = sha256(owner || workspace_slug).
    pub fn deploy_workspace_vault(
        env: Env,
        workspace_slug: Symbol,
        salt: BytesN<32>,
        owner: Address,
        approvers: Vec<Address>,
        multisig_threshold: u32,
        auditor_pubkey: BytesN<33>,
    ) -> Result<Address, FactoryError> {
        owner.require_auth();

        if env
            .storage()
            .persistent()
            .has(&DataKey::Workspace(workspace_slug.clone()))
        {
            return Err(FactoryError::WorkspaceAlreadyExists);
        }

        let wasm_hash: BytesN<32> = env
            .storage()
            .instance()
            .get(&DataKey::VaultWasmHash)
            .ok_or(FactoryError::NotInitialized)?;
        let usdc_token: Address = env
            .storage()
            .instance()
            .get(&DataKey::UsdcToken)
            .ok_or(FactoryError::NotInitialized)?;
        let escrow_contract: Address = env
            .storage()
            .instance()
            .get(&DataKey::EscrowContract)
            .ok_or(FactoryError::NotInitialized)?;

        // Deploy isolated vault contract with constructor arguments via deploy_v2
        let vault_address = env
            .deployer()
            .with_current_contract(salt)
            .deploy_v2(
                wasm_hash,
                (
                    owner.clone(),
                    approvers,
                    multisig_threshold,
                    auditor_pubkey.clone(),
                    usdc_token,
                    escrow_contract,
                ),
            );

        let record = WorkspaceRecord {
            workspace_slug: workspace_slug.clone(),
            vault_address: vault_address.clone(),
            owner: owner.clone(),
            auditor_pubkey,
            multisig_threshold,
            deployed_ledger: env.ledger().sequence(),
        };

        let count: u32 = env
            .storage()
            .instance()
            .get(&DataKey::WorkspaceCount)
            .unwrap_or(0);

        env.storage()
            .persistent()
            .set(&DataKey::Workspace(workspace_slug.clone()), &record);
        env.storage()
            .persistent()
            .set(&DataKey::WorkspaceAt(count), &workspace_slug);
        env.storage()
            .instance()
            .set(&DataKey::WorkspaceCount, &(count + 1));

        env.events().publish(
            (symbol_short!("vault_new"), workspace_slug),
            (vault_address.clone(), owner, env.ledger().sequence()),
        );

        Ok(vault_address)
    }

    pub fn get_workspace(env: Env, workspace_slug: Symbol) -> Option<WorkspaceRecord> {
        env.storage()
            .persistent()
            .get(&DataKey::Workspace(workspace_slug))
    }

    pub fn workspace_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::WorkspaceCount)
            .unwrap_or(0)
    }
}
