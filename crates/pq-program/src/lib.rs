//! Benchmark verifier program. Build once per scheme: `--features falcon512` (etc).
//! Wire format is documented in `bench/src/lib/instructions.ts` and must stay in sync.
//!
//! WARNING: no authority checks. Anyone can write to or close any buffer it owns. Measurement tool only.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint,
    entrypoint::ProgramResult,
    program_error::ProgramError,
    pubkey::Pubkey,
};

#[cfg(feature = "falcon512")]
use pq_verify::falcon512 as scheme;
#[cfg(feature = "mldsa44")]
use pq_verify::mldsa44 as scheme;
#[cfg(feature = "wots16")]
use pq_verify::wots16 as scheme;
#[cfg(feature = "wots256")]
use pq_verify::wots256 as scheme;
#[cfg(feature = "xmss")]
use pq_verify::xmss as scheme;

#[cfg(not(any(
    feature = "falcon512",
    feature = "mldsa44",
    feature = "wots16",
    feature = "wots256",
    feature = "xmss"
)))]
compile_error!("enable exactly one scheme feature: falcon512, mldsa44, wots16, wots256 or xmss");

const MSG_LEN: usize = 32;
const ERR_INVALID_SIGNATURE: u32 = 1;

entrypoint!(process_instruction);

pub fn process_instruction(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (&tag, rest) = data.split_first().ok_or(ProgramError::InvalidInstructionData)?;
    match tag {
        // Write: offset u32 LE | bytes
        0 => {
            if rest.len() < 4 {
                return Err(ProgramError::InvalidInstructionData);
            }
            let offset = u32::from_le_bytes([rest[0], rest[1], rest[2], rest[3]]) as usize;
            let chunk = &rest[4..];
            let acc = next_account_info(&mut accounts.iter())?;
            owned(acc, program_id)?;
            let mut d = acc.try_borrow_mut_data()?;
            let end = offset.checked_add(chunk.len()).ok_or(ProgramError::InvalidInstructionData)?;
            if end > d.len() {
                return Err(ProgramError::AccountDataTooSmall);
            }
            d[offset..end].copy_from_slice(chunk);
            Ok(())
        }
        // VerifyBuffer: buffer = pk | msg | sig
        1 => {
            let acc = next_account_info(&mut accounts.iter())?;
            owned(acc, program_id)?;
            let d = acc.try_borrow_data()?;
            let need = scheme::PK_LEN + MSG_LEN + scheme::SIG_LEN;
            if d.len() < need {
                return Err(ProgramError::AccountDataTooSmall);
            }
            check(scheme::verify(
                &d[..scheme::PK_LEN],
                &d[scheme::PK_LEN..scheme::PK_LEN + MSG_LEN],
                &d[scheme::PK_LEN + MSG_LEN..need],
            ))
        }
        // VerifyInline: pk | msg | sig
        2 => {
            if rest.len() != scheme::PK_LEN + MSG_LEN + scheme::SIG_LEN {
                return Err(ProgramError::InvalidInstructionData);
            }
            let (pk, tail) = rest.split_at(scheme::PK_LEN);
            let (msg, sig) = tail.split_at(MSG_LEN);
            check(scheme::verify(pk, msg, sig))
        }
        // Noop: baseline for transaction and compute-budget overhead
        3 => Ok(()),
        // Close: move all lamports to the destination and clear the data
        4 => {
            let it = &mut accounts.iter();
            let acc = next_account_info(it)?;
            let dest = next_account_info(it)?;
            owned(acc, program_id)?;
            let lamports = acc.lamports();
            **dest.try_borrow_mut_lamports()? = dest
                .lamports()
                .checked_add(lamports)
                .ok_or(ProgramError::ArithmeticOverflow)?;
            **acc.try_borrow_mut_lamports()? = 0;
            acc.try_borrow_mut_data()?.fill(0);
            Ok(())
        }
        // VerifyPkAccount: account data = pk; ix data = msg | sig
        5 => {
            if rest.len() != MSG_LEN + scheme::SIG_LEN {
                return Err(ProgramError::InvalidInstructionData);
            }
            let acc = next_account_info(&mut accounts.iter())?;
            owned(acc, program_id)?;
            let d = acc.try_borrow_data()?;
            if d.len() < scheme::PK_LEN {
                return Err(ProgramError::AccountDataTooSmall);
            }
            let (msg, sig) = rest.split_at(MSG_LEN);
            check(scheme::verify(&d[..scheme::PK_LEN], msg, sig))
        }
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn owned(acc: &AccountInfo, program_id: &Pubkey) -> ProgramResult {
    if acc.owner != program_id {
        return Err(ProgramError::IllegalOwner);
    }
    Ok(())
}

fn check(ok: bool) -> ProgramResult {
    if ok {
        Ok(())
    } else {
        Err(ProgramError::Custom(ERR_INVALID_SIGNATURE))
    }
}
