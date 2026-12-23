//! The desktop app's table-link modules, unchanged, for a browser seat — and the player's seat as
//! a worker calls it. Every value crosses as the JSON the desktop's commands use, so the page reads
//! it with the same schemas (`src/lib/table-link/wire-schema.ts`).

pub mod table_link;

use std::sync::Arc;

use send_wrapper::SendWrapper;
use serde::Serialize;
use table_link::records::Body;
use table_link::session::{self, Emit, Keeper, PlayerSeat, Unavailable};
use table_link::wire::{Invite, TableAnswer};
use wasm_bindgen::prelude::*;

fn json<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).unwrap_or_default()
}

/// Why a seat was not taken, as the desktop says it (`Unavailable`'s serde form).
fn refused(reason: Unavailable) -> JsValue {
    JsValue::from_str(&json(&reason))
}

/// What the page's join question says about an invitation, read the way the desktop reads it: the
/// table's name, the digits of the GM's key to compare with the GM's own, and the relay's host. An
/// invitation that cannot be followed, or has no relay, is refused as `join` would refuse it.
#[derive(Serialize)]
struct Described {
    table: String,
    code: String,
    relay: String,
}

#[wasm_bindgen]
pub fn describe(invite: String) -> Result<String, JsValue> {
    let invite = Invite::from_text(&invite)
        .filter(session::is_followable)
        .ok_or_else(|| refused(Unavailable::BadInvite))?;
    let relay = invite
        .relay
        .as_deref()
        .and_then(|url| url::Url::parse(url).ok())
        // a fully qualified host's root dot is not part of the name a person reads
        .and_then(|url| {
            url.host_str()
                .map(|host| host.trim_end_matches('.').to_string())
        })
        .ok_or_else(|| refused(Unavailable::BadRelay))?;
    let gm: iroh::EndpointId = invite
        .id
        .parse()
        .map_err(|_| refused(Unavailable::BadInvite))?;
    Ok(json(&Described {
        table: table_link::wire::plain_text(&invite.name),
        code: table_link::wire::table_code(gm.as_bytes()),
        relay,
    }))
}

/// A player's seat at one table, held by the worker for as long as it sits.
#[wasm_bindgen]
pub struct Seat {
    seat: Option<PlayerSeat>,
}

/// Take a seat. `on_event` hears every `TableEvent` as JSON. An invitation without a relay is
/// refused before anything dials: a browser has no other way to reach a table.
#[wasm_bindgen]
pub async fn join(
    table: String,
    invite: String,
    name: String,
    on_event: js_sys::Function,
) -> Result<Seat, JsValue> {
    let invite = Invite::from_text(&invite)
        .filter(session::is_followable)
        .ok_or_else(|| refused(Unavailable::BadInvite))?;
    if invite.relay.is_none() {
        return Err(refused(Unavailable::BadRelay));
    }
    // the page's callback lives on this worker's one thread; the session asks for Send
    let listener = SendWrapper::new(on_event);
    let emit: Emit = Arc::new(move |event| {
        let _ = listener.call1(&JsValue::NULL, &JsValue::from_str(&json(&event)));
    });
    // a web seat is one session: nothing is kept for a return
    let keep: Keeper = Arc::new(|_| {});
    let seat = session::join(table, &invite, &name, emit, keep, None)
        .await
        .map_err(refused)?;
    Ok(Seat { seat: Some(seat) })
}

#[wasm_bindgen]
impl Seat {
    /// The digits the player reads to the GM.
    pub fn code(&self) -> String {
        self.seat
            .as_ref()
            .map(|seat| seat.code.clone())
            .unwrap_or_default()
    }

    /// Show the table this character as it stands now.
    pub fn publish(&self, view: String) -> String {
        let delivery = match (self.seat.as_ref(), serde_json::from_str(&view)) {
            (Some(seat), Ok(view)) => seat.publish(view),
            _ => session::Delivery::NotDelivered,
        };
        json(&delivery)
    }

    /// Answer a request the GM made.
    pub fn respond(&self, request_id: String, answer: String) -> String {
        let delivery = match (
            self.seat.as_ref(),
            serde_json::from_str::<TableAnswer>(&answer),
        ) {
            (Some(seat), Ok(answer)) => seat.respond(request_id, answer),
            _ => session::Delivery::NotDelivered,
        };
        json(&delivery)
    }

    /// Write a record into the table's log: a roll, or a hide.
    pub fn record(&self, body: String) -> String {
        let delivery = match (self.seat.as_ref(), serde_json::from_str::<Body>(&body)) {
            (Some(seat), Ok(body)) => seat.record(body),
            _ => session::Delivery::NotDelivered,
        };
        json(&delivery)
    }

    /// Dial now, in place of the wait before the next try.
    pub fn redial(&self) {
        if let Some(seat) = &self.seat {
            seat.redial();
        }
    }

    /// Leave the table; the seat is gone after.
    pub async fn leave(&mut self) {
        if let Some(seat) = self.seat.take() {
            seat.leave().await;
        }
    }
}
