import { debugLog, getSetting, hasFeat, qualifiesForQA, ardtItemsPackId, ardtItemUuid } from './settings.js';
import { throwHealingBomb } from './HealingBomb.js';
import { getAlchIndex, qaGetIndexEntry } from "./AlchIndex.js";
import { displayUnstableConcoctionDialog, coagulantOptions } from "./AlchemistFeats.js";
import { LT } from "./localization.js";

let QA_TEXT_EDITOR;	// v13 Text editor
// Lazy so the active system (and its items pack) is resolved at call time, not import time
const acidVialId = () => ardtItemUuid("9NXufURxsBROfbz1");
const poisonVialId = () => ardtItemUuid("LqZyfGxtRGXEpzZq");

Hooks.once("init", () => {
	// v13 text editor
	QA_TEXT_EDITOR = foundry.applications.ux.TextEditor.implementation;
});

//	DialogV2 opener
export async function qaOpenDialogV2(opts) {
	const D2 = foundry.applications.api.DialogV2;
	return await D2.wait(opts);
}

// 	Clamp an ApplicationV2/DialogV2 window width (V13-safe) and also cap inner content.
export function qaClampDialog(dialog, maxPx = 820) {
	try {
		const host = dialog?.element;
		if (!host) return;
		
		const w = Math.min(maxPx, Math.floor(window.innerWidth * 0.8));

		host.style.setProperty("--app-min-width", "320px");
		host.style.setProperty("--app-max-width", `${w}px`);
		host.style.setProperty("--app-width", `${w}px`);
		host.style.setProperty("--app-grow", "0"); // prevent stretching to full width
		host.style.setProperty("--app-padding", "12px");

		// Fallback inline width for older builds
		host.style.width = `min(80vw, ${w}px)`;
		host.style.maxWidth = `${w}px`;

		// Ask the framework to reposition with this width
		if (typeof dialog.setPosition === "function") {
			const pos = dialog.setPosition({ width: w }) || {};
			const width = pos.width ?? w;
			const left = Math.max(0, (window.innerWidth - width) / 2);
			dialog.setPosition({ left });
		}

		// Also cap the inner content so it never stretches
		const root = host.shadowRoot ?? host; 
		const content = root.querySelector(".window-content, .content, form");
		if (content) {
			content.style.maxWidth = "100%";
			content.style.width = "100%";
			content.style.margin = "0 auto";
			content.style.boxSizing = "border-box";
		}
		const wrap = root.querySelector(".qa-wrapper");
		if (wrap) {
			wrap.style.maxWidth = "100%";
			wrap.style.width = "100%";
			wrap.style.margin = "0";
			wrap.style.boxSizing = "border-box";
		}	
	} catch (err) {
		debugLog(3, `qaClampDialog() | ${err?.message ?? err}`);
	}
}

// Hook for combat turn change to remove temp items on start of turn
Hooks.on("combatTurnChange", async (combat, prior, current) => {

	//only run as GM
	if (game.user.isGM) {
		// Get Setting to see if we are removing Quick Vials at start of turn
		if (getSetting("removeTempItemsAtTurnChange", true)) {

			//get previous combatant - check for Quick Vials
			const priorCombatant = combat.combatants.get(prior.combatantId)
			if (!priorCombatant) {
				debugLog("No valid prior combatant found during combatTurnChange.");
			} else {
				const priorActor = priorCombatant.actor;
				if (!priorActor || priorActor.type !== 'character') {
					debugLog("No valid prior combatant found during combatTurnChange.");
				}
				const alchemistCheck = qualifiesForQA(priorActor);
				if (!alchemistCheck.qualifies) {
					debugLog(`Prior combatant ${priorActor.name} is not an alchemist`);
				} else {
					debugLog(`"End of ${priorActor.name}'s turn, deleting Quick Vials and poisoned items.`);
					await deleteTempItems(priorActor, true); // Delete Quick Vials
				}
			}

			// Get the combatant whose turn it is
			const currentCombatant = combat.combatants.get(current.combatantId);

			// Make sure there is a current combatant
			if (!currentCombatant) {
				debugLog(2, "No valid prior combatant found during combatTurnChange.");
				return;
			}
			//Get current combatant actor
			const currentActor = currentCombatant.actor;
			// Make sure the actor exists and is a character
			if (!currentActor || currentActor.type !== 'character') {
				debugLog(1, "No valid prior combatant found during combatTurnChange.");
				return;
			}
			debugLog(1, `${currentActor.name}'S turn`);
			// Ensure current combatant is alchemist
			const alchemistCheck = qualifiesForQA(currentActor);
			if (alchemistCheck.qualifies) {
				// Delete temp items
				await deleteTempItems(currentActor);
			}
		}
	}
});

// Hook for combat end to remove temp items
Hooks.on("deleteCombat", async (combat) => {

	//only run as GM
	if (game.user.isGM) {

		// Get Setting to see if we are removing items at start of turn
		if (getSetting("removeTempItemsAtEndCombat", true)) {
			// Make surre combat object exists
			if (!combat) {
				debugLog(2, "No combat found during deleteCombat hook.");
				return;
			}

			debugLog(1, "Combat ended. Cleaning up items for combatants in Combat.");

			// Iterate through all combatants in the combat encounter
			for (const combatant of combat.combatants) {
				const actor = combatant.actor;
				// Make sure they exist and are a character
				if (!actor || actor.type !== 'character') {
					debugLog(1, `Actor associated with combatant ${combatant.name} not valid`);
					continue;
				}
				// Perform cleanup of temporary Quick Alchemy items created during combat
				await deleteTempItems(actor);
				await deleteTempItems(actor, true);
			}
		}
	}
});

//	renderChatMessageHTML Hook for .roll-attack and .use-consumable buttons
Hooks.on("renderChatMessageHTML", (message, html) => {
	html = $(html); // wrap HTMLElement (v13+ hook arg) for jQuery body

	// Handle "Roll Attack" button functionality
	html.find(".roll-attack").on("click", async (event) => {
		const itemUuid = event.currentTarget.dataset.uuid;
		const actorId = event.currentTarget.dataset.actorId;
		const itemId = event.currentTarget.dataset.itemId;

		const actor = game.actors.get(actorId);
		const item = actor?.items.get(itemId);

		if (!actor || !item) {
			debugLog(3, "Actor or item not found.");
			return;
		}

		// Ensure a target is selected
		const target = game.user.targets.first();
		if (!target) {
			ui.notifications.error(LT.quickAlchemyPleaseTarget());
			return;
		}
		
		// Check if we are using a Healing Bomb
		const isHealingBomb = item.slug?.startsWith("healing-bomb");
		if (isHealingBomb) {
			actor.rollOptions.all["healing-bomb-ardt-attack"] = true;
			debugLog(`renderChatMessage isHealingBomb: ${isHealingBomb}`);
		}	

		// Roll the attack with the appropriate MAP modifier
		game.pf2e.rollActionMacro({
			actorUUID: actor.uuid,
			type: "strike",
			itemId: item.id,
			slug: item.slug
		});
	});

	// Handle "Use" button functionality for consumables
	html.find('.use-consumable').on('click', async (event) => {
		const button = event.currentTarget;
		const itemId = button.dataset.itemId;
		const actorId = button.dataset.actorId;

		const actor = game.actors.get(actorId);
		if (!actor) {
			debugLog(2, "Actor not found.");
			return;
		}

		const item = actor.items.get(itemId);
		if (!item) {
			debugLog(2, "Item not found.");
			return;
		}

		try {
			if (item.type === "consumable") {
				// Use the `consume()` method
				await item.consume();
				debugLog(`${item.name} consumed.`);
			} else {
				debugLog(2, `${item.name} cannot be consumed.`);
			}
		} catch (error) {
			debugLog(3, `Failed to use the item: ${error.message} `, error);
		}
	});
});

//	renderChatMessageHTML Hook for collapsable messages
Hooks.on("renderChatMessageHTML", (message, html) => {
	html = $(html); // wrap HTMLElement (v13+ hook arg) for jQuery body
	let messageHook = `Hook called for message from ${message.speaker?.alias || message.flavor || "Unknown"}`;

	// Process only messages with the alias "Quick Alchemy"
	if (message.speaker.alias !== "Quick Alchemy") {
		messageHook = `${messageHook} \n -> Skipping non-Quick Alchemy message.`;
		debugLog(messageHook);
		return;
	}

	// Check if Workbench is installed and its collapse setting is enabled
	const isWorkbenchInstalled = game.modules.get("xdy-pf2e-workbench")?.active;
	const workbenchCollapseEnabled = isWorkbenchInstalled
		? game.settings.get("xdy-pf2e-workbench", "autoCollapseItemChatCardContent")
		: false;
	messageHook = `${messageHook}\n -> PF2e Workbench installed: ${isWorkbenchInstalled}`;
	messageHook = `${messageHook}\n -> Workbench collapse setting enabled: ${workbenchCollapseEnabled}`;

	// Check collapse setting
	const collapseChatDesc = getSetting("collapseChatDesc");
	messageHook = `${messageHook}\n -> Collapse setting enabled: ${collapseChatDesc}`;

	// If Workbench is managing the collapsible content, skip logic
	if (workbenchCollapseEnabled === "collapsedDefault" || workbenchCollapseEnabled === "nonCollapsedDefault") {
		messageHook = `${messageHook}\n -> Skipping collapsible functionality due to Workbench setting.`;
		debugLog(messageHook);
		return;
	}

	// Add collapsible functionality only if module's setting is enabled
	if (collapseChatDesc) {
		messageHook = `${messageHook}\n -> Adding collapsible functionality.`;

		// Collapse the content by default
		html.find('.collapsible-content').each((_, element) => {
			element.style.display = 'none';
		});

		// Handle toggle icon click
		html.find('.toggle-icon').on('click', (event) => {
			debugLog("Toggle icon clicked.");
			const toggleIcon = event.currentTarget;
			const collapsibleContent = toggleIcon.closest('.collapsible-message')?.querySelector('.collapsible-content');

			if (!collapsibleContent) {
				debugLog(2, "No collapsible content found.");
				debugLog(messageHook);
				return;
			}

			// Toggle visibility
			const isHidden = collapsibleContent.style.display === 'none' || collapsibleContent.style.display === '';
			collapsibleContent.style.display = isHidden ? 'block' : 'none';

			// Toggle icon state
			toggleIcon.classList.toggle('fa-eye', !isHidden);
			toggleIcon.classList.toggle('fa-eye-slash', isHidden);
			debugLog("Toggle icon classes updated");
		});
	} else {
		messageHook = `${messageHook}\n -> Collapsible functionality disabled; skipping.`;
	}
	debugLog(messageHook);
});

//	Hook for item use chat messages with coagulant trait
Hooks.on("renderChatMessageHTML", async (message, html, data) => {
	html = $(html); // wrap HTMLElement (v13+ hook arg) for jQuery body
	debugLog("renderChatMessageHTML hook triggered", message);
	html.find('.use-consumable').on('click', async (event) => {
		// Only act on item use messages
		const item = await fromUuid(message?.flags?.pf2e?.origin?.uuid ?? "");
		if (!item || item.type !== "consumable") return;

		// Only act on items with the "coagulant" trait
		const traits = item.system.traits?.value ?? [];
		if (!traits.includes("coagulant")) return;

		// Don't do anything if the flavor text is already present
		const existing = html.find(".card-header .card-flavor");
		if (existing.length && existing.text().includes("Coagulant Immunity")) return;

		// Inject our link under the item title
		const flavor = document.createElement("div");
		flavor.classList.add("card-flavor");
		flavor.innerHTML = `If the target has <strong><a data-uuid="Compendium.${ardtItemsPackId()}.coagulant-immunity-id">Coagulant Immunity</a></strong>, this healing has no effect.`;

		html.find(".card-header").append(flavor);
	});
});

// Healing Vial listener
Hooks.once("ready", () => {
	document.addEventListener("click", async (ev) => {
		try {
			const el = ev.target?.closest?.("[data-action]");
			if (!el) return;

			// Roll Healing (from the pre-card)
			if (el.dataset.action === "qa-roll-quick-vial-healing") {
				ev.preventDefault();

				const originActor = el.dataset.originActor ? await fromUuid(el.dataset.originActor).catch(() => null) : null;
				const originTokenDoc = el.dataset.originToken ? await fromUuid(el.dataset.originToken).catch(() => null) : null;
				const targetTokenDoc = el.dataset.targetToken ? await fromUuid(el.dataset.targetToken).catch(() => null) : null;
				const actorForRoll = originActor ?? game.actors?.get(game.user?.character ?? "") ?? null;

				const DamageRollClass = game.pf2e?.Dice?.DamageRoll ?? game.pf2e?.DamageRoll ?? Roll;
				const formula = el.dataset.formula || "1d6";

				// Roll as healing and post a proper PF2e card WITH target
				const roll = new DamageRollClass(`{${formula}[healing]}`);
				await roll.evaluate({ async: true });
				const total = Number(roll.total) || 0;
				const coagulant = coagulantOptions(originActor, true);

				await roll.toMessage(
					{
						flavor: `
							<h4 class="action"><strong>Healing Quick Vial</strong></h4>
							<div class="tags" data-tooltip-class="pf2e">
								<span class="tag" data-trait="healing">Healing</span>
								<span class="tag" data-trait="alchemical">Alchemical</span>
								<span class="tag" data-trait="consumable">Consumable</span>
							</div>
						`,
						speaker: ChatMessage.getSpeaker({ token: originTokenDoc ?? actorForRoll }),
						flags: {
							pf2e: {
								context: {
									type: "damage-roll",
									sourceType: "item",
									actor: actorForRoll?.uuid ?? null,
									token: originTokenDoc?.uuid ?? null,
									target: targetTokenDoc
										? { actor: targetTokenDoc.actor?.uuid ?? null, token: targetTokenDoc.uuid }
										: null,	// ← target must be {actor, token}, not a bare UUID string
									domains: ["damage", "healing", "item-healing"],
									options: ["healing", "alchemical", "consumable", ...coagulant],
									skipDialog: true
								}
							}
						}
					},
					{ create: true }
				);

				// Apply Healing button (GM or target owner can click)
				const targetActorUuid = targetTokenDoc?.actor?.uuid ?? null;
				const applyContent = `
					<section class="pf2e chat-card">
						<div class="message-buttons horizontal" data-identifier="quick-vial-apply">
							<section class="card-buttons">
								<button type="button"
									class="success"
									data-action="ardt-apply-healing"
									data-target="${targetActorUuid ?? ""}"
									data-heal="${total}"
									data-coagulant="${coagulant.join(" ")}">
									${LT.applyHealingBtn()}
								</button>
							</section>
						</div>
					</section>
				`;
				await ChatMessage.create({
					user: game.user.id,
					speaker: ChatMessage.getSpeaker({ token: originTokenDoc ?? actorForRoll }),
					style: CONST.CHAT_MESSAGE_STYLES.OTHER,
					content: applyContent,
					classes: ["pf2e", "chat-card"],
					trusted: true
				});
				return;
			}

			// Apply Healing (from the tiny helper)
			if (el.dataset.action === "ardt-apply-healing") {
				ev.preventDefault();

				const targetUuid = el.dataset.target ?? "";
				const heal = Number(el.dataset.heal ?? "0");
				if (!targetUuid || !Number.isFinite(heal)) return;

				const targetEntity = await fromUuid(targetUuid).catch(() => null);
				const actor = targetEntity?.actor ?? targetEntity;
				if (!actor) return;

				const canApply = game.user.isGM || actor?.isOwner || actor?.testUserPermission?.(game.user, "OWNER");
				if (!canApply) return;

				const token = actor.getActiveTokens?.()[0] ?? null;
				const rollOptions = new Set((el.dataset.coagulant ?? "").split(" ").filter(Boolean));
				await actor.applyDamage?.({ damage: -heal, token, heal: true, skipIWR: true, rollOptions });
				debugLog(`Quick Vial | Applied ${heal} healing to ${actor?.name}`);
				return;
			}
		} catch (e) {
			debugLog(2, "Quick Vial | delegated click error", e);
		}
	});
});

//	Ready Hook to expose global functions
Hooks.on("ready", async () => {
	console.log("%cPF2e Alchemist Remaster Duct Tape QuickAlchemy.js loaded", "color: aqua; font-weight: bold;");

	// Attach function to the global window object
	window.qaCraftAttack = qaCraftAttack;
	
});

//	Function to clear temporary items from inventory
async function deleteTempItems(actor, endTurn = false) {
	debugLog(`deleteTempItems() | Deleting temp items for ${actor.name}, Quick Vials = ${endTurn}`);

	let quickAlchemyItems = [];
	// See if we are deleting Quick Vials (at enf of alchemist turn)
	if (endTurn) {
		// Get Quick Vial Items (ensure slug exists)
		quickAlchemyItems = Array.from(actor.items.values()).filter(item =>
			(item.system.slug && item.system.slug.startsWith("quick-vial")) ||
			(item.name && item.name.includes("(*Poisoned)"))
		);
		debugLog(`deleteTempItems() | quickAlchemyItems: `, quickAlchemyItems);
	} else {
		// Get consumables created with Quick Alchemy (ensure name exists)
		quickAlchemyItems = Array.from(actor.items.values()).filter(item =>
			item.name && (item.name.endsWith("(*Temporary)") || item.name.includes("(*Poisoned)"))
		);
	}

	const removedItems = []; // Collect list of removed items
	const failedItems = [];
	for (const item of quickAlchemyItems) {
		try {
			await item.delete();
			removedItems.push(item.name);
		} catch (err) {
			failedItems.push({ name: item.name, reason: err?.message ?? String(err) });
		}
	}
	if (removedItems.length || failedItems.length) {
		debugLog(failedItems.length ? 2 : 1, `deleteTempItems() | removed ${removedItems.length} from ${actor.name}`, { removedItems, failedItems });
	}

	// Send a single chat message summarizing removed items
	if (removedItems.length > 0) {
		if (getSetting("createRemovedTempItemsMsg")) {

			const messageContent = `
					${LT.quickAlchemyMsgItemsRemoved({ actorname: actor.name })}
					<ul>${removedItems.map(name => `<li>${name}</li>`).join('')}</ul>
				`;
			ChatMessage.create({
				user: game.user.id,
				speaker: { alias: LT.quickAlchemy() },
				content: messageContent
			});
		}
	}
}

// Function to determine size of the actor
async function getActorSize(actor) {
	// Access the size of the actor
	const creatureSize = await actor.system.traits.size.value;
	debugLog(`getActorSize() | The size of the creature is ${creatureSize}`);
	return creatureSize;
}

// Function to send a message with a link to use a consumable item
export async function sendConsumableUseMessage(itemUuid) {
	debugLog(`sendConsumableUseMessage(${itemUuid}) called`);
	const NS = "pf2e-alchemist-remaster-ducttape";
	let item = null;
	let name = "";
	let img = "";
	let description = "";
	let actor = null;
	let traits = [];

	// Branch: Compendium UUID - pulling from index
	if (itemUuid.startsWith("Compendium.")) {
		debugLog(`sendConsumableUseMessage() | Pulling from index`);
		const idx = game.settings.get(NS, "alchIndex") || {};
		const entry = idx.items?.[itemUuid] ?? null;

		if (entry) {
			name = entry.name ?? "(no name)";
			img = entry.img ?? "icons/svg/mystery-man.svg";
			description = entry.description ?? `<em>${LT.quickAlchemyNoDesc()}</em>`;
			traits = entry.traits ?? [];
		} else {
			// fallback: actually load it
			item = await fromUuid(itemUuid);
			if (!item) {
				ui.notifications.warn(LT.notifItemNotfound());
				return;
			}
			name = item.name;
			img = item.img;
			description = item.system?.description?.value ?? "";
			traits = item.system?.traits?.value ?? [];
		}

	// Branch: Actor-owned item UUID
	} else if (itemUuid.startsWith("Actor.")) {
		debugLog(`sendConsumableUseMessage() | Pulling from item path`);
		item = fromUuidSync(itemUuid) ?? await fromUuid(itemUuid);
		if (!item) {
			ui.notifications.warn(LT.notifItemNotfound());
			return;
		}
		actor = item.actor ?? null;
		name = item.name;
		img = item.img;
		description = item.system?.description?.value ?? "";
		traits = item.system?.traits?.value ?? [];
	}

	// Extra: Coagulant note (same as before)
	const slug = item?.slug ?? "";
	const showCoagulantNote = (slug === "healing-quick-vial-temp" || traits.includes("coagulant"));
	let coagulantLink = "";
	if (showCoagulantNote) {
		const enrichedLink = await TextEditor.enrichHTML(
			`This applies @UUID[${ardtItemUuid("htVOAKfVmVYafFrQ")}]{Coagulant Immunity} for 10 minutes. ` +
			"If the target is already under the effect of <strong>Coagulant Immunity</strong>, this healing has no effect.",
			{ async: true }
		);
		coagulantLink = `<div class="card-flavor">${enrichedLink}</div>`;
	}

	// Build Chat Content
	const collapseChatDesc = getSetting("collapseChatDesc");
	const itemId = item?.id ?? "";
	const actorId = actor?.id ?? "";

	const content = `
		<div class="pf2e chat-card item-card">
			<header class="card-header flexrow">
				<h3 class="chat-portrait-text-size-name-pf2e">
					<img src="${img}" alt="${name}" width="36" height="36" class="chat-portrait-image-size-name-pf2e">
					${name}
				</h3>
			</header>

			${coagulantLink}

			${collapseChatDesc ? `
				<div class="collapsible-message">
					<i class="fas fa-eye toggle-icon" style="cursor: pointer;"></i>
					<div class="collapsible-content" style="display: none;">
						<div class="card-content">
							<p>${description}</p>
						</div>
					</div>
				</div>
			` : `
				<div class="card-content">
					<p>${description}</p>
				</div>
			`}

			${actor ? `
				<div class="card-buttons">
					<button type="button" class="use-consumable" data-item-id="${itemId}" data-actor-id="${actorId}">
						${LT.btnUse()}
					</button>
				</div>
			` : ""}
		</div>
	`;

	// Post Chat Message
	ChatMessage.create({
		user: game.user.id,
		speaker: { alias: LT.quickAlchemy(), actor: actor?.id ?? null },
		content
	});
}

/* Send Vial Attack Message ===================================================
	create chat message after creating Quick Vial prompting to
	attack or open QuickAlchemy dialog
============================================================================ */
async function sendVialAttackMessage(itemUuid, actor) {
	
	//Log the UUID
	debugLog(`sendVialAttackMessage(${itemUuid}, actor) `);

	// Fetch the item (weapon) from the provided full UUID
	const item = await fromUuid(itemUuid);
	if (!item) {
		ui.notifications.error(LT.notifItemNotfound());
		debugLog(3, `sendVialAttackMessage() | Failed to fetch item with UUID ${itemUuid}`);
		return;
	}

	// Fetch the actor associated with the item
	if (!actor) {
		const actor = item.actor;
	}
	if (!actor) {
		ui.notifications.error(LT.notifActorNotAssocItem());
		return;
	}

	// Construct the chat message content with buttons for attack rolls
	const content = `
			<p><strong>${actor.name} ${LT.quickAlchemyCreatedQvMsg()}</strong></p>
			<div class="collapsible-message">
				<i class="fas fa-eye toggle-icon"></i>
				<div class="collapsible-content" style="display: none;">
					<p>${item.system.description.value || LT.quickAlchemyNoDesc()}</p>
				</div>
			</div>
			<script>
			  const toggleIcon = document.querySelector('.collapsible-message .toggle-icon');
			  const collapsibleContent = document.querySelector('.collapsible-message .collapsible-content');
			  
			  toggleIcon.addEventListener('click', () => {
				const isHidden = collapsibleContent.style.display === 'none';
				collapsibleContent.style.display = isHidden ? 'block' : 'none';
				toggleIcon.classList.toggle('fa-eye', !isHidden);
				toggleIcon.classList.toggle('fa-eye-slash', isHidden);
			  });
			</script>
			<button class="roll-attack" data-uuid="${itemUuid}" data-actor-id="${actor.id}" data-item-id="${item.id}" data-map="0" style="margin-top: 5px;">${LT.btnRollAtk()}</button>
		`;

	// Send the message to chat
	ChatMessage.create({
		user: game.user.id,
		speaker: ChatMessage.getSpeaker({ actor: actor }),
		content: content,
	});
}

/* Send Weapon Attack Message =================================================
	create chat message after creating item prompting to attack 
============================================================================ */
export async function sendWeaponAttackMessage(itemUuid) {
	// Log the UUID for debugging purposes
	debugLog(`sendWeaponAttackMessage() | Attempting to fetch item with UUID: ${itemUuid}`);

	// Fetch the item (weapon) from the provided full UUID
	const item = await fromUuid(itemUuid);
	if (!item) {
		ui.notifications.error(LT.notifItemNotfound());
		debugLog(3, `sendWeaponAttackMessage() | Failed to fetch item with UUID ${itemUuid}`);
		return;
	}

	// Ensure the item is a weapon
	if (item.type !== "weapon") {
		ui.notifications.error(LT.notifItemNotWeapon());
		return;
	}

	// Fetch the actor associated with the item
	const actor = item.actor;
	if (!actor) {
		ui.notifications.error(LT.notifActorNotAssocItem());
		debugLog(3, "sendWeaponAttackMessage() | No actor associated with this item: ", item);
		return;
	}

	// Check if description collapsing is enabled
	const collapseChatDesc = getSetting("collapseChatDesc");

	// Construct the chat message content
	const itemName = item.name;
	const itemImg = item.img || "path/to/default-image.webp";
	const itemDescription = item.system?.description?.value || LT.quickAlchemyNoDesc();
	const content = `
			<div class="pf2e chat-card item-card" data-actor-id="${actor.id}" data-item-id="${item.id}" data-source="weapon">
				<header class="card-header flexrow">
					<h3 class="chat-portrait-text-size-name-pf2e">
						<img src="${itemImg}" alt="${itemName}" width="36" height="36" class="chat-portrait-image-size-name-pf2e">
						${itemName}
					</h3>
				</header>

				${collapseChatDesc ? `
					<div class="collapsible-message">
						<i class="fas fa-eye toggle-icon" style="cursor: pointer;"></i>
						<div class="collapsible-content" style="display: none;">
							<div class="card-content"><p>${itemDescription}</p></div>
						</div>
					</div>
				` : `
					<div class="card-content">${itemDescription}</div>
				`}

				<div class="card-buttons">
					<button type="button" class="roll-attack" data-uuid="${itemUuid}" data-actor-id="${actor.id}" data-item-id="${item.id}" data-map="0">
						${LT.btnRollAtk()}
					</button>
				</div>
			</div>
		`;

	// Send the message to chat
	ChatMessage.create({
		user: game.user.id,
		speaker: { alias: LT.quickAlchemy() },
		content: content,
	});

}

// Function to equip an item by slug
async function equipItemBySlug(slug, actor) {
	debugLog(`equipItemBySlug() | slug: ${slug}, actor:${actor.name}`);

	if (!actor) {
		const actor = canvas.tokens.controlled[0]?.actor;
		if (!actor) {
			debugLog(3, "equipItemBySlug() | No actor selected.");
			return;
		}
	}

	const item = actor.items.find((i) => i.slug === slug && i.system?.ductTaped === true);
	if (!item) {
		debugLog("equipItemBySlug() | Item not found.");
		return;
	}

	await item.update({
		"system.equipped.carryType": "held",
		"system.equipped.handsHeld": "1",
	});

	ui.notifications.info(LT.notifItemEquipped({ itemname: item.name }));
	return item._id;
}

// delete infused items that have dropped to quantity 0
async function clearInfused(actor) {
	let itemsToDelete = [];
	for (let item of actor.items) {
		if (item.system.traits?.value?.includes("infused") && item.system.quantity === 0) {
			itemsToDelete.push(item);
		}
	}

	if (itemsToDelete.length > 0) {
		debugLog(`clearInfused() | Deleting ${itemsToDelete.length} infused items with quantity 0.`);
		for (let item of itemsToDelete) {
			await item.delete();
		}
	} else {
		debugLog("clearInfused() | No infused items with quantity 0 found.");
	}
}

/* Craft Healing Quick Vial ===================================================	
	Function to craft "Healing Quick Vial" from the module compendium 
	and add "(*Temporary)" to the end of the name and custom flag
============================================================================ */
async function craftHealingVial(selectedItem, selectedActor) {
	// Define the slug for the healing quick vial
	const healingSlug = "healing-quick-vial";
	const alchemyMode = getSetting("enableSizeBasedAlchemy", "disabled");

	// Get actor size to use for new item size
	const actorSize = await getActorSize(selectedActor);

	// Ask Throw or Craft BEFORE doing anything
	const useMode = await new Promise((resolve) => {
		let resolved = false;
		try {
            const dlg = new foundry.applications.api.DialogV2({
				id: "qa-healing-vial-choice",
				modal: true,
				width: 520,
				classes: ["quick-alchemy-dialog"],
				window: { title: LT.healingVialChoiceTitle() },
				content: `
					<div style="max-width:520px">
						<p>${LT.healingVialChoiceDesc()}</p>
					</div>
				`,
				buttons: [
					{
						action: "throw",
						label: LT.btnThrow(),
						icon: "fa-solid fa-flask",
						callback: () => {
							if (!resolved) { resolved = true; resolve("throw"); }
						}
					},
					{
						action: "craft",
						label: LT.btnCraft(),
						icon: "fa-solid fa-vial",
						default: true,
						callback: () => {
							if (!resolved) { resolved = true; resolve("craft"); }
						}
					}
				],
				close: () => {
					if (!resolved) { resolved = true; resolve("craft"); }
				}
			});
			dlg.render(true);
		} catch (e) {
			debugLog(2, "craftHealingVial() | choice dialog failed, defaulting to Craft", e);
			if (!resolved) { resolved = true; resolve("craft"); }
		}
	});

	// Compute level & initial formula now (needed for Throw path even if we don't create the item)
	const actorLevel = selectedActor.system.details.level.value;
	const itemLevel = actorLevel >= 18 ? 18 : actorLevel >= 12 ? 12 : actorLevel >= 4 ? 4 : 1;
	const itemFormula = actorLevel >= 18 ? "4d6" : actorLevel >= 12 ? "3d6" : actorLevel >= 4 ? "2d6" : "1d6";

	/* THROW PATH =================================================================
		Heal equals initial damage; 
		post a Heal-style pre-card with "Roll Healing"
	============================================================================ */
	if (useMode === "throw") {
		try {
			// Require a target
			const targetToken = Array.from(game.user?.targets ?? [])[0] ?? null;
			if (!targetToken) {
				debugLog(2, "craftHealingVial() | Throw selected but no target found");
				return;
			}

			// Refs
			const originToken = selectedActor?.getActiveTokens?.()[0] ?? null;
			const originTokenUuid = originToken?.document?.uuid ?? null;
			const originActorUuid = selectedActor?.uuid ?? null;
			const targetTokenUuid = targetToken?.document?.uuid ?? null;
			const targetActorUuid = targetToken?.actor?.uuid ?? null;

			// Pre-card content
			const content = `
				<section class="pf2e chat-card">
					<header class="card-header">
						<h4 class="action">${foundry.utils.escapeHTML("Healing Quick Vial")}</h4>
						<div class="tags">
							<span class="tag" data-slug="healing">Healing</span>
							<span class="tag" data-slug="alchemical">Alchemical</span>
							<span class="tag" data-slug="consumable">Consumable</span>
						</div>
					</header>
					<div class="message-content">
						<p><strong>${foundry.utils.escapeHTML(selectedActor?.name ?? "Someone")}</strong> ${
							LT.throwsAt()
						} <strong>${foundry.utils.escapeHTML(targetToken?.name ?? targetActorUuid ?? "target")}</strong>.</p>
					</div>
					<div class="message-buttons horizontal" data-identifier="quick-vial-roll">
						<section class="card-buttons">
							<button type="button"
								class="success"
								data-action="qa-roll-quick-vial-healing"
								data-origin-actor="${foundry.utils.escapeHTML(originActorUuid ?? "")}"
								data-origin-token="${foundry.utils.escapeHTML(originTokenUuid ?? "")}"
								data-target-actor="${foundry.utils.escapeHTML(targetActorUuid ?? "")}"
								data-target-token="${foundry.utils.escapeHTML(targetTokenUuid ?? "")}"
								data-formula="${foundry.utils.escapeHTML(itemFormula)}">
								${LT.rollHealingBtn()}
							</button>
						</section>
					</div>
				</section>
			`;

			await ChatMessage.create({
				user: game.user.id,
				speaker: ChatMessage.getSpeaker({ actor: selectedActor, token: originToken ?? selectedActor }),
				style: CONST.CHAT_MESSAGE_STYLES.OTHER,
				content,
				classes: ["pf2e", "chat-card"],
				trusted: true,	// keep the button intact
				flags: {
					"pf2e-alchemist-remaster-ducttape": {
						healingQuickVial: true,
						mode: "throw-pre",
						itemSlug: "healing-quick-vial",
						originActorUuid,
						originTokenUuid,
						targetActorUuid,
						targetTokenUuid,
						baseFormula: itemFormula
					}
				}
			});
		} catch (err) {
			debugLog(2, "craftHealingVial() | Throw path error", err);
		}
		return;
	}

	/* CRAFT PATH =================================================================
		create (or increment) a drinkable vial with proper traits
	============================================================================ */
	// Check if the item already exists in the actor's inventory
	const existingItem = selectedActor.items.find(item =>
		item.slug === healingSlug &&
		item.system.ductTaped === true
	);

	if (existingItem) {
		// Item exists, increase its quantity
		const newQuantity = existingItem.system.quantity + 1;
		await existingItem.update({ "system.quantity": newQuantity });
		debugLog(`craftHealingVial() | Increased quantity of ${existingItem.name} to ${newQuantity}`);
		sendConsumableUseMessage(existingItem.uuid);
		return;
	} else {
		// Item does not exist, retrieve from compendium
		const compendium = game.packs.get(ardtItemsPackId());
		if (!compendium) {
			debugLog(3, "craftHealingVial() | Compendium not found.");
			return;
		}

		try {
			// Find the item in the compendium
			const compendiumIndex = await compendium.getIndex();
			const healingItemEntry = compendiumIndex.find(entry => entry.system.slug === "healing-quick-vial-temp");
			if (!healingItemEntry) {
				debugLog(3, "craftHealingVial() | Healing Quick Vial not found in compendium.");
				return;
			}

			// Get the full item document from the compendium
			const healingItem = await compendium.getDocument(healingItemEntry._id);

			// Clone the item to make modifications
			const modifiedItem = healingItem.toObject();

			// Add custom module tags
			modifiedItem.system.ductTaped = true;
			modifiedItem.system.publication.authors = "TheJoester";
			modifiedItem.system.publication.license = "ORC";
			modifiedItem.system.publication.title = "PF2e Alchemist Remaster Duct Tape";

			// Ensure final slug/name
			modifiedItem.system.slug = healingSlug;

			// Adjust Quick Vial Level & initial "damage" (used as healing)
			modifiedItem.system.level.value = itemLevel;
			modifiedItem.system.damage = modifiedItem.system.damage ?? {};
			modifiedItem.system.damage.formula = itemFormula;

			// Traits: remove acid/splash; add coagulant & healing; add elixir (since Craft/drink)
			try {
				const trPath = "system.traits.value";
				const cur = foundry.utils.getProperty(modifiedItem, trPath) ?? [];
				const next = new Set(cur);
				next.delete("acid");
				next.delete("splash");
				next.add("coagulant");
				next.add("healing");
				next.add("elixir"); // craft/drink path only
				foundry.utils.setProperty(modifiedItem, trPath, Array.from(next));
				debugLog("craftHealingVial() | Craft traits set:", Array.from(next));
			} catch (trErr) {
				debugLog(2, "craftHealingVial() | Trait mutate error", trErr);
			}

			// Rename the item
			modifiedItem.name = "Healing Quick Vial (*Temporary)";

			// If we are using size based quick alchemy, modify size
			if (alchemyMode !== "disabled") {
				if (alchemyMode === "tinyOnly" && actorSize !== "tiny") {
					debugLog("craftHealingVial() | tinyOnly enabled | Actor is not tiny.");
				} else {
					modifiedItem.system.size = actorSize; // Adjust size if necessary
				}
			}

			// Add the item to the actor's inventory
			const createdItem = await selectedActor.createEmbeddedDocuments("Item", [modifiedItem]);
			debugLog(`craftHealingVial() | Crafted `, createdItem);
			const createdItemUuid = createdItem[0].uuid;
			debugLog(`craftHealingVial() | createdItemUuid: ${createdItemUuid}`);

			// Show/use the crafted vial (drink)
			sendConsumableUseMessage(createdItemUuid);
		} catch (error) {
			debugLog(3, "craftHealingVial() | Error retrieving Healing Quick Vial from compendium: ", error);
		}
	}
}

/* Craft Vial =================================================================
	Function to craft Quick Vial using Quick Alchemy and add "(*Temporary)" 
	to the end of the name and custom tag to any item created with this 
	Quick Alchmy macro so that it can be removed at the end of the turn and 
	ensured that when attacking it is using the same item.
============================================================================ */
async function craftVial(selectedItem, selectedActor, selectedType = "acid", specialIngredient = "none") {
	debugLog(`craftVial() | Selected Vial: ${selectedItem?.name} || No Name}`); // Selected Vial: 
	debugLog(`craftVial() | Selected Actor: ${selectedActor?.name} || No Name}`); // Selected acrtor: 

	if (!selectedItem || !selectedActor) {
		debugLog(3, "craftVial() | Invalid item or actor provided.");
		return;
	}
	let newItemSlug = "";

	const alchemyMode = getSetting("enableSizeBasedAlchemy", "disabled");

	// Get actor size to use for new item size
	const actorSize = await getActorSize(selectedActor);

	// Check if the item exists in inventory, has an asterisk, and is infused
	const itemExists = selectedActor.items.find((item) =>
		item.system.ductTaped === true &&
		item.name.endsWith(`(${selectedType})(*Temporary)`) &&
		item.system.traits?.value?.includes("infused")
	);

	if (itemExists) { // Item exists increase quantity
		newItemSlug = itemExists.slug;
		// Item exists, increase quantity of existing infused item
		const newQty = itemExists.system.quantity + 1;
		await itemExists.update({ "system.quantity": newQty });
	} else { // Item does not exist, craft new one
		// Duplicate and modify the item, adding custom flags
		const modifiedItem = foundry.utils.duplicate(selectedItem);
		modifiedItem.system.traits.value.push("infused"); // Add infused trait

		// Replace the "acid" trait with the selected damage type
		if (selectedType !== "acid") {
			const traitIndex = modifiedItem.system.traits.value.indexOf("acid");
			if (traitIndex > -1) {
				// Replace the trait at the found index
				modifiedItem.system.traits.value[traitIndex] = selectedType;
			} else {
				// If "acid" is not found, just add the new trait
				modifiedItem.system.traits.value.push(selectedType);
			}

			// Update the item's damage type
			if (modifiedItem.system.damage) {
				modifiedItem.system.damage.damageType = selectedType;
				modifiedItem.system.damage.critDamageType = selectedType;
			} else {
				debugLog("craftVial() | Item does not have a damage property to update.");
			}
		}

		// Replace materials if selected
		if (specialIngredient !== "none") {
			modifiedItem.system.traits.value.push(specialIngredient);
			modifiedItem.system.material.grade = "standard";
			modifiedItem.system.material.type = specialIngredient;
		}

		// Add custom module tags
		modifiedItem.system.ductTaped = true;
		modifiedItem.system.publication.authors = "TheJoester";
		modifiedItem.system.publication.license = "ORC";
		modifiedItem.system.publication.title = "PF2e Alchemist Remaster Duct Tape module";
		modifiedItem.system.publication.remaster = true;

		// Get slug for returning
		newItemSlug = modifiedItem.system.slug;

		// Append "(*Temporary)" to the name for visual identification
		if (!modifiedItem.name.endsWith(`(${selectedType})(*Temporary)`)) {
			modifiedItem.name = `Quick Vial (${selectedType})(*Temporary)`;
		}

		// If we are using size based quick alchemy, modify size
		if (alchemyMode !== "disabled") {
			if (alchemyMode === "tinyOnly" && actorSize !== "tiny") {
				debugLog("craftVial() | tinyOnly enabled | Actor is not tiny.");
			} else {
				modifiedItem.system.size = actorSize; // Adjust size if necessary
			}
		}

		// Adjust Quick Vial Level
		// Determine the actor's level
		const actorLevel = selectedActor.system.details.level.value;
		// Determine the highest crafting tier based on actor's level
		const itemLevel = actorLevel >= 18 ? 18 : actorLevel >= 12 ? 12 : actorLevel >= 4 ? 4 : 1;
		modifiedItem.system.level.value = itemLevel;

		// Create the items for the actor
		const createdItem = await selectedActor.createEmbeddedDocuments("Item", [modifiedItem]);
		debugLog("craftVial() | Created item with Quick Alchemy: ", createdItem);
	}
	debugLog(`craftVial() | Returning ${newItemSlug}`);
	return newItemSlug; // return slug
}


/* Craft Item =================================================================
	Function to craft item using Quick Alchemy and add "(*Temporary)" to the 
	end of the name and a custom tag "ductTapped" to any item created with 
	this Quick Alchmy macro so that it can be removed at the end of the turn 
	and ensured that when attacking it is using the same item.
============================================================================ */
async function craftItem(selectedItem, selectedActor, count = 1) {
	debugLog(`craftItem() | Selected Item: ${selectedItem?.name} || No Name}`);
	debugLog(`craftItem() | Selected Actor: ${selectedActor?.name} || No Name}`);

	const alchemyMode = getSetting("enableSizeBasedAlchemy", "disabled");

	if (!selectedItem || !selectedActor) {
		debugLog(3, "craftItem() | Invalid item or actor provided.");
		return;
	}

	// Get actor size to use for new item size
	const actorSize = await getActorSize(selectedActor);

	// Check if the item exists in inventory, has an asterisk, and is infused
	const itemExists = selectedActor.items.find((item) =>
		item.slug === selectedItem?.slug &&
		item.system.ductTaped === true &&
		item.name.endsWith("(*Temporary)") &&
		item.system.traits?.value?.includes("infused")
	);

	if (itemExists) {
		// Item exists, increase quantity of existing infused item
		const newQty = itemExists.system.quantity + 1;
		await itemExists.update({ "system.quantity": newQty });
		// Notify AlchemistFeats so Powerful Alchemy chat message still fires
		Hooks.callAll("ardt:existingItemCrafted", itemExists, selectedActor);
	} else {
		// Duplicate and modify the item, adding custom flags
		const modifiedItem = foundry.utils.duplicate(selectedItem);
		// Add custom module tags
		modifiedItem.system.ductTaped = true;
		modifiedItem.system.publication.authors = "TheJoester";
		modifiedItem.system.publication.license = "ORC";
		modifiedItem.system.publication.title = "PF2e Alchemist Remaster Duct Tape module";
		modifiedItem.system.publication.remaster = true;
		// Improbable Elixirs: a known level-<=9 potion crafted via Quick Alchemy
		// becomes an infused alchemical elixir (drops magical, gains alchemical/elixir/infused)
		const traitsValue = modifiedItem.system.traits?.value ?? [];
		const isImprobableElixirPotion =
			hasFeat(selectedActor, "improbable-elixirs") &&
			traitsValue.includes("potion") &&
			!traitsValue.includes("alchemical") &&
			(modifiedItem.system.level?.value ?? 99) <= 9;

		if (isImprobableElixirPotion) {
			const traitSet = new Set(traitsValue);
			traitSet.delete("magical");
			traitSet.add("alchemical");
			traitSet.add("elixir");
			traitSet.add("infused");
			modifiedItem.system.traits.value = [...traitSet];
		} else {
			// Add Infused trait
			modifiedItem.system.traits.value.push("infused");
		}
		// Append "(*Temporary)" to the name for visual identification
		if (!modifiedItem.name.endsWith("(*Temporary)")) {
			modifiedItem.name += " (*Temporary)";
		}

		// If we are using size based quick alchemy, modify size
		if (alchemyMode !== "disabled") {
			if (alchemyMode === "tinyOnly" && actorSize !== "tiny") {
				debugLog("craftItem() | tinyOnly enabled | Actor is not tiny.");
			} else {
				modifiedItem.system.size = actorSize; // Adjust size if necessary
			}
		}

		// Create the items for the actor
		const createdItem = await selectedActor.createEmbeddedDocuments("Item", [modifiedItem]);
		debugLog("craftItem() | Created item with Quick Alchemy: ", createdItem);
	}
	return selectedItem?.slug;
}

//	Function to get count of versatile vials in actor's inventory
export function getVersatileVialCount(actor) {
	// Verify valid actor passed
	if (!actor || !actor.items) {
		debugLog(3, "getVersatileVialCount() | Error: no valid actor passed");
		return 0; // Return 0 instead of undefined for better consistency
	}

	// Get count of versatile-vial items
	const totalVialCount = actor.items
		.filter(item => item.slug === "versatile-vial")
		.reduce((count, vial) => count + (vial.system.quantity || 0), 0);
	return totalVialCount;
}

//	Function to consume a versatile vial when crafting with quick alchemy
export async function consumeVersatileVial(actor, slug, count = 1) {
	if (!actor) {
		debugLog(3, "consumeVersatileVial(): Actor not found.");
		return false;
	}

	// If we are crafting a veratile vial, Quick Vial, or Healing Vial do not consume, return true
	if (slug.startsWith("versatile-vial") || slug.startsWith("quick-vial") || slug.startsWith("healing-quick-vial")) {
		debugLog(`consumeVersatileVial() | Crafted item with slug ${slug} without consuming vial.`);
		return true;
	}

	// Find versatile-vial in inventory
	const regularVial = actor.items.find(item => item.slug === "versatile-vial");

	// Consume versatile vial
	if (regularVial && regularVial.system.quantity >= count) {
		await regularVial.update({ "system.quantity": regularVial.system.quantity - count });
		debugLog(`consumeVersatileVial() | Consumed ${count} versatile vial(s): ${regularVial.name}`);
		return true;
	}

	// No vial available to consume
	debugLog("consumeVersatileVial(): No versatile vials available to consume.");
	ui.notifications.warn(LT.notifNoVialConsume());
	return false;
}

//	Function to process formulas with a progress bar
export async function processFormulasWithProgress(actor) {
	// Get known formulas
	const formulas = actor?.system.crafting?.formulas || [];
	const formulaCount = formulas.length;

	if (!formulaCount) {
		debugLog(`processFormulasWithProgress() | No formulas available for actor ${actor?.name ?? "Unknown"}`);
		return { weaponOptions: "", consumableOptions: "" };
	}

	// Prepare progress bar dialog
	let progress = 0;
	const total = formulas.length;

	const progressDialog = new foundry.applications.api.DialogV2({
		window: { title: LT.quickAlchemy() },
		classes: ["quick-alchemy-dialog"],
		content: `
			<div>
				<p>${LT.quickAlchemyProcessingMsg({ formulacount: formulaCount })}</p>
				<progress id="progress-bar" value="0" max="${total}" style="width: 100%;"></progress>
			</div>
		`,
		buttons: [
			{
                action: "noop",
                label: LT.ok(),
                icon: "",
                callback: () => {},
                disabled: true
            }
		],
		close: () => {}
	});
	progressDialog.render(true);

	// Arrays to store entry objects
	const weaponEntries = [];
	const consumableEntries = [];

	// Gather entries in respective arrays
	let listProcessedFormulas = "";
	for (let [index, formula] of formulas.entries()) {
		try {
			// INDEX FIRST, THEN ASYNC DOC FALLBACK
			let entry = await qaGetIndexEntry(formula.uuid);

			if (!entry || !(entry?.traits?.length || entry?.system?.traits?.value?.length)) {
				try {
					entry = await fromUuid(formula.uuid);
				} catch (e) {
					debugLog(3, `processFormulasWithProgress() | fromUuid fallback failed for ${formula.uuid}: ${e?.message ?? e}`);
					entry = null;
				}
			}
			// ----------------------------------------------------------

			// Update progress
			progress++;
			const progressBar = document.getElementById("progress-bar");
			if (progressBar) progressBar.value = progress;

			// Check if entry is null
			if (!entry) {
				listProcessedFormulas += `\n-> entry ${formula.uuid} is null`;
				continue;
			}

			// Normalize slug to work for both index rows and full docs
			const itemSlug = entry?.slug ?? entry?.system?.slug ?? game?.pf2e?.system?.sluggify?.(entry?.name) ?? entry?.name ?? "";
			listProcessedFormulas += `\n-> slug: ${itemSlug} | uuid: ${entry.uuid ?? formula.uuid}`;

			// Skip versatile vial
			if (itemSlug === "versatile-vial") {
				listProcessedFormulas += ` | versatile-vial ... skipping`;
				continue;
			}

			// Pull traits (lowercased); support index rows (entry.traits) and full docs (system.traits.value)
			const traitsRaw =
				entry?.system?.traits?.value ??
				entry?.traits?.value ??			
				entry?.traits ??				
				entry?._source?.system?.traits?.value ??
				[];
			const traits = Array.isArray(traitsRaw) ? traitsRaw.map(t => String(t).toLowerCase()) : [];
			const isAlchemical = traits.includes("alchemical");
			// get item level & Check for improbable elixir (consumables only)
			const level = entry?.system?.level?.value ?? entry?.level ?? null;
			const improbableElixir = traits.includes("potion") && level !== null && level <= 9;

			// For Double Brew, include ONLY alchemical weapons/consumables
			if (entry.type === "weapon") {
				if (!isAlchemical) {
					listProcessedFormulas += ` | skipped (weapon not alchemical)`;
					continue;
				}
				weaponEntries.push(entry);
				listProcessedFormulas += ` | added to weaponEntries`;
			} else if (entry.type === "consumable" || entry.type === "ammo") {
				// "ammo" is alchemical ammunition; group it with consumables
				//Check for improbable-elixirs feat
				if (hasFeat(actor, "improbable-elixirs")) {
					if (!improbableElixir && !isAlchemical) {
						listProcessedFormulas += ` | skipped (consumable not Alchemical and not eligible for Improbable Elixirs)`;
						continue;
					}
				} else {
					if (!isAlchemical) {
						listProcessedFormulas += ` | skipped (consumable not alchemical)`;
						continue;
					}
				}
				consumableEntries.push(entry);
				listProcessedFormulas += ` | added to consumableEntries`;
			} else {
				// not a weapon/consumable
				listProcessedFormulas += ` | ignoring.`;
			}
		} catch (err) {
			debugLog(3, `\n -> processFormulasWithProgress() | error at i=${index}, uuid=${formula?.uuid}: ${err?.message ?? err}`);
			continue; // don’t let one item kill the whole run
		}
	}

	debugLog(`processFormulasWithProgress() | Processed Formulas:\n ${listProcessedFormulas}`);
	
	// Close progress dialog
	progressDialog.close();

	// Sort entries by name then level (ignoring text in parentheses)
	const sortEntries = (entriesToSort) => {
		entriesToSort.sort((a, b) => {
			const nameA = a.name.replace(/\s*\(.*?\)/g, "").trim();
			const nameB = b.name.replace(/\s*\(.*?\)/g, "").trim();
			const nameComparison = nameA.localeCompare(nameB);
			if (nameComparison !== 0) return nameComparison;
			const levelA = (a.system?.level?.value ?? a.level ?? 0);
			const levelB = (b.system?.level?.value ?? b.level ?? 0);
			return levelB - levelA;
		});
	};
	sortEntries(weaponEntries);
	sortEntries(consumableEntries);

	// Generate sorted options
	const weaponOptions = weaponEntries.map(entry => `<option value="${entry.uuid}">${entry.name}</option>`).join("");
	const consumableOptions = consumableEntries.map(entry => `<option value="${entry.uuid}">${entry.name}</option>`).join("");

	// Close progress dialog - just in case
	progressDialog.close();

	// Return categorized entries
	return { weaponOptions, consumableOptions };
}

//	Function to process FILTERED formulas with a progress bar
export async function processFilteredFormulasWithProgress(actor, type, slug) {
	if (!type) {
		debugLog(3, "processFilteredFormulasWithProgress(): No type passed");
		return { filteredEntries: [] };
	}
	debugLog(`processFilteredFormulasWithProgress(} | Filtering by type: ${type}`);

	// Get known formulas
	const formulas = actor?.system.crafting?.formulas || [];
	const formulaCount = formulas.length;

	// make sure there are formulas
	if (!formulas.length) {
		debugLog(`processFilteredFormulasWithProgress() | No formulas available for actor ${actor.name}`);
		return { filteredEntries: [] };
	}

	// Progress bar dialog
	let progress = 0;
	const total = formulas.length;
	const progressDialog = new foundry.applications.api.DialogV2({
		window: { title: LT.quickAlchemy() },
		classes: ["quick-alchemy-dialog"],
		content: `
				<div>
					<p>${LT.quickAlchemyProcessingMsg({ formulacount: formulaCount })}</p>
					<progress id="progress-bar" value="0" max="${total}" style="width: 100%;"></progress>
				</div>
			`,
		buttons: [
			{
				action: "noop",
				label: LT.ok(),
				icon: "",
				callback: () => { },
				disabled: true
			}
		],
		close: () => { }
	});
	progressDialog.render(true);

	// Arrays to store entry objects
	const filteredEntries = [];
	// per-iteration detail folded into one summary after the loop
	const added = [], skipped = [], nullEntries = [], failed = [];

	// Gather entries in respective arrays
	for (let [index, formula] of formulas.entries()) {
		try {
			let entry = await qaGetIndexEntry(formula.uuid);
			if (!entry || !(entry?.traits?.length || entry?.system?.traits?.value?.length)) {
				try {
					entry = await fromUuid(formula.uuid);
				} catch (e) {
					failed.push({ uuid: formula.uuid, reason: e?.message ?? String(e) });
					entry = null;
				}
			}

			// Update progress
			progress++;
			const progressBar = document.getElementById("progress-bar");
			if (progressBar) progressBar.value = progress;

			// Skip null or partial entries safely
			if (!entry) {
				nullEntries.push(formula.uuid);
				continue;
			}

			// compute once per entry (BEFORE any logs/use)
			const itemSlug = entry?.slug ?? entry?.system?.slug ?? entry?.name ?? "";
			const rawType = entry?.type ?? entry?.system?.type?.value ?? "";
			// Alchemical ammunition is its own "ammo" document type; group it with consumables (Munitions Machinist, etc.)
			const entryType = rawType === "ammo" ? "consumable" : rawType;
			const traitsRaw =
				entry?.system?.traits?.value ??
				entry?.traits?.value ??			
				entry?.traits ??				
				entry?._source?.system?.traits?.value ??
				[];
			const traits = Array.isArray(traitsRaw) ? traitsRaw.map(t => String(t).toLowerCase()) : [];
			// debugLog(`${entry.name} traits = `, traits);
			const isAlchemical = traits.includes("alchemical");
			// get item level & Check for improbable elixir (consumables only)
			const level = entry?.system?.level?.value ?? entry?.level ?? null;
			const improbableElixir = traits.includes("potion") && level !== null && level <= 9;
			
			// Skip Versatile Vials
			if (itemSlug === "versatile-vial") continue;
			//	Check only food items for Wandering Chef dedication
			if (type === "food") {
				// otherTags may live on the flattened index entry or a full document
				const otherTagsRaw =
					entry?.otherTags ??
					entry?.system?.traits?.otherTags ??
					entry?._source?.system?.traits?.otherTags ??
					[];
				const tags = Array.isArray(otherTagsRaw) ? otherTagsRaw.map(t => String(t).toLowerCase()) : [];
				if (tags.includes("alchemical-food")) {
					if (slug) {
						if (itemSlug.toLowerCase().includes(slug.toLowerCase())) {
							filteredEntries.push(entry);
						}
						continue;
					}
					filteredEntries.push(entry);
				}
			} else if (entryType === type) {
				// Require the "alchemical" trait when selecting weapons or consumables
				const requireAlchemical = type === "weapon" || type === "consumable";
				if (hasFeat(actor, "improbable-elixirs")) { // if actor has improbable elixirs, allow non-alchemical consumables that meet criteria
					if (requireAlchemical && !improbableElixir && !isAlchemical) {
						skipped.push({ slug: itemSlug, reason: "not alchemical / not improbable-elixir" });
						continue;
					}
				} else if (requireAlchemical && !isAlchemical) {
					skipped.push({ slug: itemSlug, reason: "not alchemical" });
					continue;
				}

				// Apply slug filter if provided
				if (slug) {
					if (itemSlug.toLowerCase().includes(slug.toLowerCase())) {
						filteredEntries.push(entry);
						added.push(itemSlug);
					}
					continue;
				}

				filteredEntries.push(entry);
				added.push(itemSlug);
			}
		} catch (err) {
			failed.push({ uuid: formula?.uuid, reason: err?.message ?? String(err) });
			continue; // don't let a bad record stall the run
		}
	}

	// Close progress dialog
	progressDialog.close();

	// Sort entries by name then level, ignoring text in parentheses
	filteredEntries.sort((a, b) => {
		const nameA = a.name.replace(/\s*\(.*?\)/g, "").trim();
		const nameB = b.name.replace(/\s*\(.*?\)/g, "").trim();
		const nameComparison = nameA.localeCompare(nameB);
		if (nameComparison !== 0) return nameComparison;
		const levelA = (a.system?.level?.value ?? a.level ?? 0);
		const levelB = (b.system?.level?.value ?? b.level ?? 0);
		return levelB - levelA;
	});

	const summary = { type, kept: filteredEntries.length, added, skipped, nullEntries, failed };
	if (failed.length) debugLog(2, `processFilteredFormulasWithProgress() | filtered by ${type} with ${failed.length} failure(s)`, summary);
	else debugLog(`processFilteredFormulasWithProgress() | filtered by ${type}`, summary);
	return { filteredEntries };
}

//	Function to process Filtered inventory with progress bar
//	This is to find Elixir of life to make Healing Bomb
export async function processFilteredInventoryWithProgress(actor, type, slug) {
	
	//	Make sure type was passed
	if (!type) {
		debugLog(3, "processFilteredInventoryWithProgress() | No type passed!");
		return { filteredEntries: [] };
	}
	debugLog(`processFilteredInventoryWithProgress() | Filtering by type: ${type}`);

	const filteredEntries = [];
	const inventory = actor?.inventory?.contents;
	const inventoryCount = inventory.length;
	
	// Make sure there is inventory
	if (!inventoryCount) {
		debugLog(`processFilteredInventoryWithProgress() | No inventory found for ${actor.name}`);
		return { filteredEntries: [] };
	}

	// Prepare progress bar dialog
	let progress = 0;
	const total = inventoryCount;
	var listProcessedInventory = "";

	const progressDialog = new foundry.applications.api.DialogV2({
		window: { title: LT.quickAlchemy() },
		classes: ["quick-alchemy-dialog"],
		content: `
				<div>
					<p>${LT.quickAlchemyProcessingMsg({ formulacount: inventoryCount })}</p>
					<progress id="progress-bar" value="0" max="${total}" style="width: 100%;"></progress>
				</div>
			`,
		buttons: [
			{
				action: "noop",
				label: LT.ok(),
				icon: "",
				callback: () => { },
				disabled: true
			}
		],
		close: () => { }
	});
	progressDialog.render(true);
	const progressBar = document.getElementById("progress-bar");

	for (let item of inventory) {
		// Update progress
		progress++;
		if (progressBar) progressBar.value = progress;

		if (item.type === type) {
			if (slug) {
				if (item.slug.toLowerCase().includes(slug.toLowerCase())) {
					listProcessedInventory += `\n -> added ${item.slug} to filteredEntries`;
					filteredEntries.push(item);
				}
				continue;
			}
		}
	}

	debugLog(`processFilteredInventoryWithProgress() | Processed Items:\n${listProcessedInventory}`);

	// Close progress dialog
	progressDialog.close();

	// Return categorized entries
	debugLog(`processFilteredInventoryWithProgress() | Returning filteredEntries: `, filteredEntries);

	// Sort entries by name then level ignoring text in parenthesis 
	filteredEntries.sort((a, b) => {
		const nameA = a.name.replace(/\s*\(.*?\)/g, "").trim(); // Remove text in parentheses
		const nameB = b.name.replace(/\s*\(.*?\)/g, "").trim();
		const nameComparison = nameA.localeCompare(nameB);
		if (nameComparison !== 0) return nameComparison; // Sort by name if names differ
		const levelA = (a.system?.level?.value ?? a.level ?? 0);
		const levelB = (b.system?.level?.value ?? b.level ?? 0);
		return levelB - levelA; // Otherwise, sort by item level descending
	});

	return { filteredEntries };

	// Close progress dialog - just in case
	progressDialog.close();
}

//	Helper function for craftButton() and craftAttackButton()
async function handleCrafting(uuid, actor, { quickVial = false, doubleBrew = false, attack = false, selectedType = "acid", specialIngredient = "none", sendChat = true }) {
	debugLog(`handleCrafting(${uuid}, ${actor.name}, ${quickVial}, ${doubleBrew}, ${attack}, ${selectedType}, ${specialIngredient}, ${sendChat}) called.`);
	// Make sure uuid was passed
	if (uuid === "none") {
		debugLog("handleCrafting() | No item selected for crafting.");
		return;
	}

	/*
		Helper function to insert slight delay to avoid
		'This action no longer exists!' error. 
	*/
	async function delayedRollActionMacro(actor, initialItem, maxAttempts = 5, delay = 200) {
		let attempts = 0;

		while (attempts < maxAttempts) {
			const item = actor.items.get(initialItem?.id);
			if (item) {
				debugLog(`handleCrafting() | Item found on attempt ${attempts + 1}. Rolling strike.`);
				game.pf2e.rollActionMacro({
					actor: actor,
					type: "strike",
					item: item,
					itemId: item.id,
					slug: item.slug,
				});
				return;
			}

			attempts++;
			debugLog(`handleCrafting() | Attempt ${attempts} | Item not found, retrying in ${delay}ms...`);
			await new Promise(resolve => setTimeout(resolve, delay));
		}

		debugLog(`handleCrafting() | Failed to find item after ${maxAttempts} attempts.`);
	}

	// Get Selected Item Object from uuid
	const selectedItem = await fromUuid(uuid);
	if (!selectedItem) return;
	// Check if crafting Quick Vial
	let newItemSlug = "";
	if (quickVial) {
		newItemSlug = await craftVial(selectedItem, actor, selectedType, specialIngredient);
	} else {
		newItemSlug = await craftItem(selectedItem, actor, selectedType);
	}
	debugLog(`handleCrafting() | newItemSlug: ${newItemSlug}`);

	const temporaryItem = actor.items.find(item =>
		item.slug === newItemSlug &&
		item.name.endsWith("(*Temporary)")
	);

	if (!temporaryItem) {
		debugLog("handleCrafting() | Failed to find temporary item created by Quick Alchemy.");
		return;
	}

	const vialConsumed = await consumeVersatileVial(actor, temporaryItem.slug, 1);
	if (!vialConsumed) {
		debugLog("handleCrafting() | No versatile vials available.");
		ui.notifications.error(LT.notifNoVialAvail());
		return;
	}
	debugLog(`handleCrafting() | equipItemBySlug(${temporaryItem.slug}, ${actor.name})`);
	const newUuid = await equipItemBySlug(temporaryItem.slug, actor);
	if (!newUuid) {
		debugLog(3, `handleCrafting() | Failed to equip item with slug: ${temporaryItem.slug}`);
		ui.notifications.error(LT.notifFailedEquipItem());
		return;
	}

	const sendMsg = async (itemType, uuid, actor) => {
		debugLog(`handleCrafting() | sendMsg => itemType: ${itemType} | newUuid: ${newUuid} | actor: ${actor.name} | sendChat: ${sendChat}`);

		// Do not send if setting is disabled
		const msgSetting = getSetting("sendAtkToChat") && sendChat;
		if (!msgSetting) return;

		switch (itemType) {
			case 'weapon':
				sendWeaponAttackMessage(uuid);
				break;
			case 'vial':
				sendVialAttackMessage(uuid, actor);
				break;
			case 'consumable':
			case 'ammo':
				sendConsumableUseMessage(uuid);
				break;
			default:
				debugLog("handleCrafting() |Unknown item type for crafting.");
		}
	}

	const formattedUuid = `Actor.${actor.id}.Item.${newUuid}`;
	debugLog(`handleCrafting() |formattedUuid: ${formattedUuid}`);

	// Determine behavior based on parameters
	if (doubleBrew) {
		// Send message to chat based on item type
		debugLog(`handleCrafting() | Double Brew enabled, sending item to chat only | newUuid: ${formattedUuid} | actor: `, actor);
		await sendMsg(temporaryItem.type, formattedUuid, actor);
	} else if (attack) {
		if (getSetting("sendAtkToChat")) await sendMsg(temporaryItem.type, formattedUuid, actor);
		debugLog(`handleCrafting() | temporaryItem.id: ${temporaryItem.id} | temporaryItem.slug: ${temporaryItem.slug}`);
		await delayedRollActionMacro(actor, temporaryItem);
	} else {
		// Send message to chat based on item type
		await sendMsg(temporaryItem.type, formattedUuid, actor);
	}
	return temporaryItem;
};

//	Function to process craft button
export async function craftButton(actor, itemUuid, dbItemUuid, itemType, {selectedType = "acid", specialIngredient = "none", sendMsg = true} = {}) {
	const selectedUuid = itemUuid;
	const dbSelectedUuid = dbItemUuid;
	debugLog(`craftButton() | Item Selection: ${selectedUuid}`);
	debugLog(`craftButton() | itemType: ${itemType} | selectedType: ${selectedType} | specialIngredient: ${specialIngredient} | sendMsg: ${sendMsg}`);
	debugLog(`craftButton() | Double Brew Selection: ${dbSelectedUuid}`);
	var temporaryItem = null;

	// Check if we are making Quick Vial
	if (itemType === 'vial') {
		debugLog(`craftButton() | handleCrafting=> uuid: ${selectedUuid} | itemTye: ${itemType} | actor: ${actor.name} | selectedType: ${selectedType}`);
		temporaryItem = await handleCrafting(selectedUuid, actor, { quickVial: true, doubleBrew: false, attack: false, selectedType: selectedType, specialIngredient: specialIngredient, sendChat: sendMsg});
		debugLog(`craftButton() | Double Brew: handleCrafting=> uuid: ${dbSelectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		if (dbSelectedUuid == selectedUuid) { // We are creating another Quick Vial
			await handleCrafting(dbSelectedUuid, actor, { quickVial: true, doubleBrew: true, attack: false, selectedType: selectedType, specialIngredient: specialIngredient, sendChat: sendMsg});
		} else {
			await handleCrafting(dbSelectedUuid, actor, { quickVial: false, doubleBrew: true, attack: false, selectedType: selectedType, sendChat: sendMsg});
		}
	} else {
		debugLog(`craftButton() | handleCrafting=> uuid: ${selectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		temporaryItem = await handleCrafting(selectedUuid, actor, { quickVial: false, doubleBrew: false, attack: false, selectedType: selectedType, sendChat: sendMsg});
		debugLog(`craftButton() | handleCrafting=> uuid: ${dbSelectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		await handleCrafting(dbSelectedUuid, actor, { quickVial: false, doubleBrew: true, attack: false, selectedType: selectedType, sendChat: sendMsg});
	}
	return temporaryItem;
}

//	Function to process craft and attack button
async function craftAttackButton(actor, itemUuid, dbItemUuid, itemType, selectedType = "acid", specialIngredient = "none") {
	const selectedUuid = itemUuid;
	const dbSelectedUuid = dbItemUuid;
	debugLog(`craftAttackButton() | Item Selection: ${selectedUuid}`);
	debugLog(`craftAttackButton() | itemType: ${itemType} | selectedType: ${selectedType} | specialIngredient: ${specialIngredient}`);
	debugLog(`craftAttackButton() | Double Brew Selection: ${dbSelectedUuid}`);

	// Check if we are making Quick Vial
	if (itemType === 'vial') {
		debugLog(`craftAttackButton() | handleCrafting=> uuid: ${selectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		await handleCrafting(selectedUuid, actor, { quickVial: true, doubleBrew: false, attack: true, selectedType: selectedType, specialIngredient: specialIngredient});
		debugLog(`craftAttackButton() | Double Brew: handleCrafting=> uuid: ${dbSelectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		if (dbSelectedUuid == selectedUuid) { // We are creating another Quick Vial
			await handleCrafting(dbSelectedUuid, actor, { quickVial: true, doubleBrew: true, attack: false, selectedType: selectedType, specialIngredient: specialIngredient});
		} else {
			await handleCrafting(dbSelectedUuid, actor, { quickVial: false, doubleBrew: true, attack: false, selectedType: selectedType, specialIngredient: specialIngredient});
		}
	} else {
		debugLog(`craftAttackButton() | handleCrafting=> uuid: ${selectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		await handleCrafting(selectedUuid, actor, { quickVial: false, doubleBrew: false, attack: true, selectedType: selectedType, specialIngredient: specialIngredient});
		debugLog(`craftAttackButton() | handleCrafting=> uuid: ${dbSelectedUuid} | actor: ${actor.name} | selectedType: ${selectedType}`);
		await handleCrafting(dbSelectedUuid, actor, { quickVial: false, doubleBrew: true, attack: false, selectedType: selectedType, specialIngredient: specialIngredient});
	}
}

//	Function to process crafting healing bomb
async function craftHealingBomb(actor, elixirUuid) {
	debugLog(`craftHealingBomb() | Item Selection: ${elixirUuid}`);
	var healingSlug = "healing-bomb";
	var elixir = await fromUuid(elixirUuid);
	debugLog(`elixir: `, elixir);
	if (!elixir) {
		debugLog(`craftHealingBomb() | Actor not found`);
		ui.notifications.error(LT.notifActorNotfound());
		return;
	}
	const elixirStrength = (elixir.system?.slug ?? "").split("-").at(-1).toLowerCase();
	debugLog(`craftHealingBomb() | elixirStrength: ${elixirStrength}`);

	// Get base item from compendium
	const compendium = game.packs.get(ardtItemsPackId());
	if (!compendium) {
		debugLog(3, "craftHealingBomb() | Compendium not found.");
		return;
	}

	try {
		async function throwBomb(createdItem) {
			debugLog("craftHealingBomb() | throwBomb() - Item Selection: ", createdItem);
			const createdItemUuid = createdItem.uuid;
			await createdItem.update({
				"system.equipped.carryType": "held",
				"system.equipped.handsHeld": "1",
			});
			if (getSetting("healingBombPC2Errata")) {
				await throwHealingBomb(actor, createdItem);
			} else {
				sendWeaponAttackMessage(createdItemUuid);
			}
		}

		// Find the item in the compendium
		const compendiumIndex = await compendium.getIndex({ fields: ["system.slug"] });
		const healingItemEntry = compendiumIndex.find(e => e.system?.slug === "healing-bomb-ardt");
		if (!healingItemEntry) {
			debugLog(3, "craftHealingBomb() | Healing Quick Vial not found in compendium.");
			return;
		}

		// Get the full item document from the compendium
		const healingItem = await compendium.getDocument(healingItemEntry._id);
		// Check if the item already exists in the actor's inventory
		const existingItem = actor.items.find(item =>
			item.slug === healingSlug &&
			item.system.ductTaped === true &&
			item.name.includes(`(${elixirStrength.charAt(0).toUpperCase() + elixirStrength.slice(1)})`) &&
			((item.system.traits?.value?.includes("infused") && elixir.system.traits?.value?.includes("infused")) ||
				(!item.system.traits?.value?.includes("infused") && !elixir.system.traits?.value?.includes("infused")))
		);

		if (existingItem) {
			// Item exists, increase quantity of existing infused item
			const newQty = existingItem.system.quantity + 1;
			await existingItem.update({ "system.quantity": newQty });
			await throwBomb(existingItem);
			return;
		}

		// Clone the item to make modifications
		const modifiedItem = healingItem.toObject();

		// Rename the item
		modifiedItem.name += ` (${elixirStrength.charAt(0).toUpperCase() + elixirStrength.slice(1)}) (*Temporary)`;
		modifiedItem.name += ` ${elixir.system.traits.value.includes("infused") ? "(Infused)" : ""}`;

		// Add custom module tags
		modifiedItem.system.ductTaped = true;
		modifiedItem.system.publication.authors = "Panda";
		modifiedItem.system.publication.license = "ORC";
		modifiedItem.system.publication.title = "PF2e Alchemist Remaster Duct Tape";

		modifiedItem.system.damage.die = "d6";
		// Adjust Quick Vial Level
		switch (elixirStrength) {
			case "minor":
				modifiedItem.system.level.value = 1;
				modifiedItem.system.damage.dice = 1;
				modifiedItem.system.splashDamage.value = 1;
				modifiedItem.system.bonus.value = 1;
				break;
			case "lesser":
				modifiedItem.system.level.value = 5;
				modifiedItem.system.damage.dice = 3;
				modifiedItem.system.damage.modifier = 6;
				modifiedItem.system.splashDamage.value = 3;
				modifiedItem.system.bonus.value = 1;
				break;
			case "moderate":
				modifiedItem.system.level.value = 9;
				modifiedItem.system.damage.dice = 5;
				modifiedItem.system.damage.modifier = 12;
				modifiedItem.system.splashDamage.value = 5;
				modifiedItem.system.bonus.value = 2;
				break;
			case "greater":
				modifiedItem.system.level.value = 13;
				modifiedItem.system.damage.dice = 7;
				modifiedItem.system.damage.modifier = 18;
				modifiedItem.system.splashDamage.value = 7;
				modifiedItem.system.bonus.value = 2;
				break;
			case "major":
				modifiedItem.system.level.value = 15;
				modifiedItem.system.damage.dice = 8;
				modifiedItem.system.damage.modifier = 21;
				modifiedItem.system.splashDamage.value = 8;
				modifiedItem.system.bonus.value = 3;
				break;
			case "true":
				modifiedItem.system.level.value = 19;
				modifiedItem.system.damage.dice = 10;
				modifiedItem.system.damage.modifier = 27;
				modifiedItem.system.splashDamage.value = 10;
				modifiedItem.system.bonus.value = 3;
				break;
			default:
				debugLog(3, "craftHealingBomb() | Healing Quick Vial not found in compendium.");
				return;
		}

		if (elixir.system.traits.value.includes("infused")) {
			modifiedItem.system.traits.value.push("infused"); // Add infused trait
		}

		const newQty = elixir.system.quantity - 1;
		if (newQty <= 0) {
			await elixir.delete();
		} else {
			await elixir.update({ "system.quantity": newQty });
		}

		// // Add the item to the actor's inventory
		const createdItem = await actor.createEmbeddedDocuments("Item", [modifiedItem]);
		debugLog(`craftHealingBomb() | Crafted `, createdItem);
		await throwBomb(createdItem[0]);

	} catch (error) {
		debugLog(3, "craftHealingBomb() | Error retrieving Healing Quick Vial from compendium: ", error);
	}
}

//	Function to display Double Brew content in dialogs
export function getDoubleBrewFormContent({ actor, doubleBrewFeat, isArchetype }) {
	let content = "";

	if (!doubleBrewFeat) return content;

	const vialCount = getVersatileVialCount(actor);
	if (vialCount > 1) {
		// Return a promise for async processing of formulas
		return processFormulasWithProgress(actor).then(({ weaponOptions, consumableOptions }) => {
			return `
				<h3>${LT.doubleBrewFeat()}</h3>
				<p>${LT.quickAlchemyDbPrompt()}</p>
				<div>
					<label for="db-item-selection">${LT.quickAlchemyChooseItem()}:</label>
					<select id="db-item-selection" name="db-item-selection">
						<option value="none">${LT.none()}</option>
						${weaponOptions}
						${consumableOptions}
					</select>
				</div>
				<br/>`;
		});
	} else if (!isArchetype) {
		// Static option to create a versatile vial
		content = `
			<div>
				<h3>${LT.doubleBrewFeat()}</h3>
				<p>${LT.quickAlchemyDbCraftVv({ vialcount: vialCount })}</p>
				<label for="db-item-selection">${LT.doubleBrew()}:</label>
				<select id="db-item-selection" name="db-item-selection">
					<option value="none">${LT.none()}</option>
					<option value="Compendium.pf2e.equipment-srd.Item.ljT5pe8D7rudJqus">Versatile Vial</option>
				</select>
			</div>
			<br/>`;
	}

	return Promise.resolve(content); // Always return a Promise for consistency
}

//	Function to display healing bomb dialog
async function displayHealingBombDialog(actor, alreadyCrafted = false, elixir = null) {
	async function displayInventorySelectDialog(actor, filteredEntries) {
		debugLog(`displayInventorySelectDialog() | actor: ${actor.name}`);
		var options = filteredEntries.map(entry => `<option value="${entry.uuid}">${entry.name}</option>`).join("");
		let content = `
						<form>
							<div>
								<h3 style="text-align:center;padding-bottom:10px;">${LT.healingBombSelectInventory()}</h3>
								<select id="item-selection" name="item-selection" style="display: inline-block;margin-top: 5px; overflow-y: auto;">${options}</select>
								<br/><br/>
							</div>
						</form>`;

		const buttons = [
			{
				action: "crafthealingbomb",
				label: LT.healingBombCraft(),
				icon: "fas fa-hammer",
				callback: async (event, button, dialog) => {
					if (!actor) {
						debugLog(`displayHealingBombDialog() | Actor not found.`);
						return;
					}
					var selectedUuid = button.form.elements["item-selection"]?.value || "none";
					craftHealingBomb(actor, selectedUuid);
				}
			},
			{
				action: "back",
				label: LT.back(),
				icon: "fas fa-arrow-left",
				callback: () => qaDialog(actor)
			}
		];

		new foundry.applications.api.DialogV2({
			window: {
				title: LT.healingBomb(),
				// width: 450
			},
			classes: ["quick-alchemy-dialog"],
			content,
			buttons,
			default: "crafthealingbomb",
			render: (html) => {
				html.find('button:contains("Craft")').css({
					width: "100px",
					height: "40px",
					fontSize: "14px"
				});
				html.find('button:contains("Back")').css({
					width: "50px",
					height: "40px",
					fontSize: "14px"
				});
			}
		}).render(true);
	}

	debugLog(`displayHealingBombDialog() |  actor: ${actor.name}`);
	if (!alreadyCrafted) {
		// Build main content 
		let content = `
						<form>
							<div>
								<h4 style="text-align:center;padding-bottom:10px;">${LT.healingBombSelectCraftInventory()}</h4>
								<br/><br/>
							</div>
						</form>`;

		const buttons = [
			{
				action: "craft",
				label: LT.craft(),
				icon: "fas fa-hammer",
				callback: async (event, button, dialog) => {
					if (!actor) {
						debugLog(`displayHealingBombDialog() |  Actor not found`);
						return;
					}
					displayCraftingDialog(actor, "healing-bomb");
				}
			},
			{
				action: "inventory",
				label: LT.inventory(),
				icon: "fas fa-hammer",
				callback: async (event, button, dialog) => {
					if (!actor) {
						debugLog(`displayHealingBombDialog() |  Actor not found`);
						return;
					}
					debugLog(actor);
					const { filteredEntries } = await processFilteredInventoryWithProgress(actor, "consumable", "elixir-of-life");
					await displayInventorySelectDialog(actor, filteredEntries);
				}
			},
			{
				action: "back",
				label: LT.back(),
				icon: "fas fa-arrow-left",
				callback: () => qaDialog(actor)
			}
		];

		new foundry.applications.api.DialogV2({
			window: {
				title: LT.healingBomb(),
				// width: 450
			},
			classes: ["quick-alchemy-dialog"],
			content,
			buttons,
			default: "inventory",
			render: (html) => {
				html.find('button:contains("Inventory")').css({
					width: "100px",
					height: "40px",
					fontSize: "14px"
				});
				html.find('button:contains("Craft")').css({
					height: "40px",
					fontSize: "14px"
				});
				html.find('button:contains("Back")').css({
					width: "50px",
					height: "40px",
					fontSize: "14px"
				});
			}
		}).render(true);
		return;
	} else {
		if (!elixir) {
			const { filteredEntries } = await processFilteredInventoryWithProgress(actor, "consumable", "elixir-of-life");
			await displayInventorySelectDialog(actor, filteredEntries);
		} else {
			await craftHealingBomb(actor, elixir.uuid);
		}
	}
}

//	Function to display crafting dialog
async function displayCraftingDialog(actor, itemType) {

	debugLog(`displayCraftingDialog() | actor: ${actor.name} | itemType: ${itemType}`);

	// Check if actor has double brew feat
	const { isArchetype } = qualifiesForQA(actor);
	const doubleBrewFeat = hasFeat(actor, "double-brew");
	debugLog(`displayCraftingDialog() | doubleBrewFeat: ${doubleBrewFeat}`);
	let content = ``;
	let options = "";
	let selectedUuid = "";
	let dbSelectedUuid = "";
	let craftItemButtons = {};
	let consumeVialButtons = {};
	let newItemSlug = "";
	let selectedType = "acid"; // default to acid
	let specialIngredient = "none";
	// get show formula description setting
	const showDesc = game.settings.get("pf2e-alchemist-remaster-ducttape", "showFormulaDescription");
	//	Description Style
	const descStyle = `
		<style>
			/* v13-safe fallback tokens */
			:host, .quick-alchemy-dialog {
				--qa-border-color: var(--color-border,
					var(--color-border-light-primary, #6b7280)); /* fallback if theme var missing */
				--qa-card-bg: var(--app-background, transparent);
			}

			.quick-alchemy-dialog .qa-wrapper { width:100%; box-sizing:border-box; }
			.quick-alchemy-dialog .qa-wrapper select { width:100%; box-sizing:border-box; }

			/* card wrapper like v12 */
			.quick-alchemy-dialog .qa-card {
				border: 1px solid var(--qa-border-color);
				border-radius: 8px;
				padding: 10px;
				background: var(--qa-card-bg);
				box-sizing: border-box;
			}

			/* description box */
			.quick-alchemy-dialog #qa-desc {
				max-height: 40vh;
				overflow: auto;
				padding: .5em;
				border: 1px solid var(--qa-border-color);
				border-radius: 6px;
				box-sizing: border-box;
			}

			:where(.quick-alchemy-dialog) :where(#qa-desc) :where(.qa-desc-title) {
				font-size: 1.2em !important;     /* ~20% larger than body text */
				font-weight: 700 !important;      /* bold */
				line-height: 1.25 !important;
				text-decoration: underline !important;
				text-underline-offset: 2px !important;
				margin: 0 0 .4em 0 !important;    /* bit of spacing under the title */
				display: block !important;
			}

			.quick-alchemy-dialog #qa-desc img { max-width:100%; height:auto; }
			.quick-alchemy-dialog #qa-desc table { width:100%; display:block; overflow:auto; }
			.quick-alchemy-dialog #qa-desc pre,
			.quick-alchemy-dialog #qa-desc code { white-space: pre-wrap; word-break: break-word; }
		</style>`;
		
	// Get uuid of vial dependant on if actor is toxicologist
	let uuid = hasFeat(actor, "toxicologist") ? poisonVialId() || acidVialId() : acidVialId();

	// Check type of item 
	if (itemType === 'vial') {

		// Make Sure target is selected
		const target = game.user.targets.size > 0 ? [...game.user.targets][0] : null;
		if (!target) {
			ui.notifications.error(LT.notifPleaseTarget());
			qaDialog(actor);
			return;
		}

		// Make sure module compendium is available 
		const compendium = game.packs.get(ardtItemsPackId());
		if (!compendium) {
			debugLog(3, "displayCraftingDialog() | Compendium not found.");
			return;
		}

		// Get vial item from uuid of Quick Vial item from module compendium
		const item = await fromUuid(uuid);
		if (!item) {
			debugLog(3, `displayCraftingDialog() | No item found for quick vial using UUID: ${uuid}`);
			return;
		}
		debugLog(`displayCraftingDialog() | actor: ${actor.name} |itemType: ${itemType} | uuid: ${uuid} | item name: ${item.name}`);

		//	Helper function to determine damage type based on target 
		//	resistances, immunities, and weaknesses
		async function getBestDamageType(target) {
			// Ensure the target and syntheticActor exist
			if (!target?.document?.delta?.syntheticActor?.system?.attributes) {
				debugLog(`displayCraftingDialog() | Target or synthetic actor attributes not found.`);
				return "poison"; // Default to poison
			}

			// Extract the syntheticActor and its attributes
			const attributes = target.document.delta.syntheticActor.system.attributes;

			// Helper function to get the value from arrays of resistances and weaknesses
			const getValue = (arr, type) => arr.find(entry => entry.type === type)?.value || 0;

			// Calculate damage type effectiveness
			const poisonModifier = getValue(attributes.weaknesses || [], "poison") - getValue(attributes.resistances || [], "poison");
			const acidModifier = getValue(attributes.weaknesses || [], "acid") - getValue(attributes.resistances || [], "acid");
			let bestDamageType = "poison"; // Default to poison

			// Check immunities
			const immunities = attributes.immunities || [];
			if (immunities.some(imm => imm.type === "poison")) {
				bestDamageType = "acid";
				if (game.user.isGM) debugLog("Target is immune to poison; choosing Acid.");
			} else if (immunities.some(imm => imm.type === "acid")) {
				bestDamageType = "poison";
				if (game.user.isGM) debugLog("Target is immune to acid; choosing Poison.");
			} else if (acidModifier > poisonModifier) {
				bestDamageType = "acid";
				if (game.user.isGM) debugLog(`getBestDamageType() | Target is immune to poison selecting acid damage. | Poison Modifier = ${poisonModifier} | Acid Modifier = ${acidModifier}`);
			} else {
				bestDamageType = "poison";
				if (game.user.isGM) debugLog(`getBestDamageType() | Poison is more effective | Poison Modifier = ${poisonModifier}, Acid Modifier = ${acidModifier}`);
			}
			debugLog(`getBestDamageType() | Best damage type determined: ${bestDamageType}`);
			return bestDamageType;
		}

		// Apply Toxicologist poison Effect from compendium and let the Effect prompt for weapon.
		// damageType retrieved from getBestDamageType(target).
		async function applyToxicologistPoisonEffectPrompt(actor, damageType = "poison") {
			try {
				if (!actor) return;

				// effect UUIDs
				const UUID_FIELD = ardtItemUuid("BaklfPmQqwS0wOca"); // effect-field-vial-poison
				const UUID_ADV   = ardtItemUuid("EoZVxuHxf6qbHVP1"); // effect-advanced-vial-poison

				// Pick which effect to apply
				const useAdvanced = hasFeat(actor, "advanced-vials-toxicologist");
				const effectUuid  = useAdvanced
					? UUID_ADV
					: hasFeat(actor, "toxicologist")
						? UUID_FIELD
						: null;

				if (!effectUuid) {
					debugLog("applyToxicologistPoisonEffectPrompt() | Actor lacks Toxicologist feats.");
					return;
				}

				// Remove any existing copies so they don't stack
				const poisonSlugs = new Set(["effect-field-vial-poison", "effect-advanced-vial-poison"]);
				const toRemove = actor.items
					.filter(it => it.type === "effect" && poisonSlugs.has(it.slug))
					.map(it => it.id);
				if (toRemove.length) await actor.deleteEmbeddedDocuments("Item", toRemove);

				// Load the effect from compendium
				const src = await fromUuid(effectUuid);
				if (!src) {
					debugLog(3, `applyToxicologistPoisonEffectPrompt() | Effect not found: ${effectUuid}`);
					return;
				}

				// Prepare for embedding
				const eff = src.toObject();
				eff.system ??= {};

				// Expire at the end of the CURRENT turn
				eff.system.duration = { value: 0, unit: "rounds", expiry: "turn-end" };
				if (game.combat?.combatant?.actor?.id === actor.id) {
					eff.system.start = {
						value: game.time.worldTime,
						initiative: game.combat.combatant.initiative
					};
				}
				eff.system.tokenIcon = { show: true };

				// Localization labels
				const FIELD_LABEL = LT.fieldvialLbl();
				const ADV_LABEL = LT.advfieldvialLbl();
				const ADV_PERSIST_LABEL = LT.advPersistLabel();

				// If the pack stored names as keys, force-localize the item name
				if (typeof eff.name === "string") {
					eff.name = useAdvanced ? ADV_LABEL : FIELD_LABEL;
				}

				// ensure ChoiceSet RE flag matches selectors
				// Also set the damage type on all DamageDice rules (acid vs poison)
				for (const r of eff.system.rules ?? []) {
					if (r?.key === "ChoiceSet") {
						r.flag = r.flag ?? "injuryPoisonWeapon";
						delete r.selection; // keep prompt
						// Optional: localize prompt if you stored a key there
						if (typeof r.prompt === "string") {
							r.prompt = game.i18n.localize(r.prompt);
						}
					}
					// DamageDice = vial damage; FlatModifier w/ damageCategory persistent = Advanced Vials splash-value persistent
					if (r?.key === "DamageDice" || r?.key === "FlatModifier") {
						r.damageType = damageType; // swap poison -> acid if needed

						const isPersistent = r.category === "persistent" || r.damageCategory === "persistent";

						// Localize rule labels for chat clarity
						if (typeof r.label === "string") {
							if (useAdvanced && isPersistent) {
								r.label = ADV_PERSIST_LABEL;
							} else {
								r.label = useAdvanced ? ADV_LABEL : FIELD_LABEL;
							}
						}
					}
				}

				const [created] = await actor.createEmbeddedDocuments("Item", [eff]);
				if (!created) {
					debugLog(3, "applyToxicologistPoisonEffectPrompt() | Failed to create effect.");
					return;
				}

				debugLog(`Applied ${created.name} (${damageType}) to ${actor.name}`);
				ui.notifications.info(LT.notifSelectWeaponForPoison());
			} catch (err) {
				debugLog(3, "applyToxicologistPoisonEffectPrompt() | Error:", err);
			}
		}

		// If actor has chirurgeon feat
		if (hasFeat(actor, "chirurgeon")) {
			const userConfirmed = await foundry.applications.api.DialogV2.confirm({
				content: `<p>${LT.quickAlchemyCraftHealingVial()}</p>`,
				window: { title: LT.quickAlchemyChirurgeon() },
				classes: ["quick-alchemy-dialog"],
				rejectClose: false,
				modal: true
			});

			if (userConfirmed) {
				newItemSlug = await craftHealingVial(item, actor);
				return;
			}
		}

		//	Check if actor has bomber Feat		
		if (hasFeat(actor, "bomber")) {
		debugLog(`displayCraftingDialog() | Feat 'bomber' detected.`);

			// Prompt for damage type
			selectedType = await foundry.applications.api.DialogV2.prompt({
				window: { title: LT.quickAlchemyFieldVialBomber() },
				classes: ["quick-alchemy-dialog"],
				content: `
						<form>
							<div class="form-group" style="display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px;">
								<label for="damage-type">${LT.dmgType()}:</label>
								<select id="damage-type" name="damage-type">
									<option value="acid">${LT.acid()}</option>
									<option value="cold">${LT.cold()}</option>
									<option value="electricity">${LT.electricity()}</option>
									<option value="fire">${LT.fire()}</option>
								</select>
							</div>
						</form>
					`,
				ok: {
					label: LT.ok(),
					callback: (event, button, dialog) => button.form.elements["damage-type"].value
				}
			});

			// Prompt for special ingredient
			if (hasFeat(actor, "advanced-vials-bomber")) {
				debugLog(`displayCraftingDialog() | Feat 'advanced-vials-bomber' detected.`);
				specialIngredient = await foundry.applications.api.DialogV2.prompt({
					window: { title: LT.quickAlchemyAdvVialBomber() },
					classes: ["quick-alchemy-dialog"],
					content: `
							<form>
								<div class="form-group" style="display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px;">
									<label for="special-ingredient">${LT.specialIngredient()}:</label>
									<select id="special-ingredient" name="special-ingredient">
										<option value="none">${LT.none()}</option>
										<option value="adamantine">${LT.adamantine()}</option>
										<option value="cold-iron">${LT.coldIron()}</option>
										<option value="dawnsilver">${LT.dawnsilver()}</option>
									</select>
								</div>
							</form>
						`,
					ok: {
						label: LT.add(),
						callback: (event, button, dialog) => button.form.elements["special-ingredient"].value
					}
				});
			}
		}

		// Check if the actor has the Toxicologist feat
		if (hasFeat(actor, "toxicologist")) {
			selectedType = "poison"; // change default to poison
			debugLog(`displayCraftingDialog() | Toxicologist feat detected | vial damage type changed to ${selectedType}`);

			// Prompt for injury poison or Quick Vial bomb
			const isInjuryPoison = await new Promise((resolve) => {
				new foundry.applications.api.DialogV2({
					window: { title: LT.quickAlchemyToxicologistOptions() },
					classes: ["quick-alchemy-dialog"],
					content: `<p>${LT.quickAlchemyApplyInjuryPoison()}</p>`,
					buttons: [
						{
							action: "yes",
							label: LT.injuryPoison(),
							callback: () => resolve(true)
						},
						{
							action: "no",
							label: LT.quickVialBomb(),
							callback: () => resolve(false)
						},
						{
							action: "back",
							label: LT.back(),
							icon: "fas fa-arrow-left",
							callback: () => {
								qaDialog(actor);
								resolve(null);
							}
						}
					],
					default: "no"
				}).render(true);
			});

			// See if we are changing damage type 
			selectedType = await getBestDamageType(target); // Default to poison
			uuid = selectedType === "poison" ? poisonVialId() : selectedType === "acid" ? acidVialId() : poisonVialId();

			debugLog(`displayCraftingDialog() | selectedType: ${selectedType} | uuid: ${uuid}`);

			if (isInjuryPoison) {
				debugLog(`displayCraftingDialog() | Applying Toxicologist injury poison Effect (prompts for weapon).`);

				await applyToxicologistPoisonEffectPrompt(actor, selectedType);
				return;
			}
		}

		// Check if actor has mutagenist feat
		if (hasFeat(actor, "advanced-vials-mutagenist")) {
			debugLog(`displayCraftingDialog() | Advanced Vials Mutagenist feat detected!`);
			async function applyEffectFromCompendium(actor) {
				// Define the exact effect UUID
				const effectUUID = ardtItemUuid("0Zpa9OfNcTUlNc2t");

				// Get the effect document from the compendium
				const effect = await fromUuid(effectUUID);

				if (!effect) {
					debugLog(3, "displayCraftingDialog() | Failed to retrieve effect from compendium.");
					return;
				}

				// Apply the effect to the actor
				const newEffect = foundry.utils.duplicate(effect.toObject());
				await actor.createEmbeddedDocuments("Item", [newEffect]);

				debugLog(1, `displayCraftingDialog() | Applied effect "${newEffect.name}" to ${actor.name}`);
				ui.notifications.info(LT.notifApplyEffectActor({ effectname: newEffect.name, actorname: actor.name }));
			}

			// Setup dialog
			let promptConsumeVial = await new Promise((resolve) => {
				const buttons = [
					{
						action: "qv",
						label: LT.quickVial(),
						icon: "pf2-icon D",
						callback: async () => {
							await applyEffectFromCompendium(actor);
							resolve("qv");
						}
					}
				];

				if (getVersatileVialCount(actor) >= 1) {
					buttons.push({
						action: "vv",
						label: LT.versatileVial(),
						icon: "pf2-icon A",
						callback: async () => {
							let selectedSlug = "none";
							await consumeVersatileVial(actor, selectedSlug);
							await applyEffectFromCompendium(actor);
							resolve("vv");
						}
					});
				}

				buttons.push({
					action: "no",
					label: LT.btnNo(),
					icon: "fas fa-times",
					callback: () => resolve(null)
				});

				new foundry.applications.api.DialogV2({
					window: { title: LT.quickAlchemyMutagenistOptions() },
					classes: ["quick-alchemy-dialog"],
					content: `<p>${LT.quickAlchemyConsumeVial()}</p>`,
					buttons,
					default: "qv"
				}).render(true);
			});


		}

		debugLog(`displayCraftingDialog() | uuid: ${uuid}`);
		// Build HTML Content
		let content = `<form>
				${descStyle}
				<div>
					<select id="item-selection" name="item-selection" style="display: none;">
						<option value="${uuid}">Quick Vial</option>
					</select>
				</div>`;
		
		// Show Double Brew content (if applicable)
		const doubleBrewContent = await getDoubleBrewFormContent({ actor, doubleBrewFeat, isArchetype });
		content += doubleBrewContent;

		content += `</form>`;

		const buttons = [
			{
				action: "craftAttack",
				label: LT.craftAttack(),
				icon: "fas fa-bomb",
				callback: async (event, button, dialog) => {
					if (!actor) {
						debugLog(`displayCraftingDialog() | Actor not found`);
						return;
					}

					const target = game.user.targets.size > 0 ? [...game.user.targets][0] : null;
					if (!target) {
						ui.notifications.error(LT.notifPleaseTarget());
						displayCraftingDialog(actor, 'vial');
						return;
					}

					if (hasFeat(actor, "toxicologist")) selectedType = await getBestDamageType(target);

					selectedUuid = button.form.elements["item-selection"]?.value || "none";
					dbSelectedUuid = button.form.elements["db-item-selection"]?.value || "none";

					debugLog(`displayCraftingDialog() | selectedUuid: ${selectedUuid} | dbSelectedUuid: ${dbSelectedUuid}`);
					craftAttackButton(actor, selectedUuid, dbSelectedUuid, itemType, selectedType, specialIngredient);
				}
			},
			{
				action: "craft",
				label: LT.craft(),
				icon: "fas fa-hammer",
				callback: async (event, button, dialog) => {
					if (!actor) {
						debugLog(LT.notifActorNotfound());
						return;
					}

					selectedUuid = button.form.elements["item-selection"]?.value || "none";
					dbSelectedUuid = button.form.elements["db-item-selection"]?.value || "none";

					debugLog(`displayCraftingDialog() | selectedUuid: ${selectedUuid} | dbSelectedUuid: ${dbSelectedUuid}`);
					craftButton(actor, selectedUuid, dbSelectedUuid, itemType, { selectedType: selectedType, specialIngredient: specialIngredient });
				}
			},
			{
				action: "back",
				label: LT.back(),
				icon: "fas fa-arrow-left",
				callback: () => qaDialog(actor)
			}
		];

		new foundry.applications.api.DialogV2({
			window: {
				title: LT.quickAlchemy(),
				// width: 450
			},
			classes: ["quick-alchemy-dialog"],
			content,
			buttons,
			default: "craftvial",
			render: (html) => {
				html.find('button:contains("Craft")').css({
					width: "100px",
					height: "40px",
					fontSize: "14px"
				});
				html.find('button:contains("Attack")').css({
					height: "40px",
					fontSize: "14px"
				});
				html.find('button:contains("Back")').css({
					width: "50px",
					height: "40px",
					fontSize: "14px"
				});
			}
		}).render(true);
	
	} else if (itemType === "healing-bomb") { // We are crafting Healing Bomb
		
		// Get list of Elixir of Life formulas
		const { filteredEntries } = await processFilteredFormulasWithProgress(actor, "consumable", "elixir-of-life");
		const options = filteredEntries.map(e => `<option value="${e.uuid}">${e.name}</option>`).join("");
		
		debugLog(`displayCraftingDialog() | ${actor.name} wants to make a healing bomb`);

		// Build content (no description box for Healing Bomb)
		let content = `
			<form>
				${descStyle}
				<div class="qa-wrapper">
					<h3>${LT.quickAlchemySelectItemType({ itemtype: "Elixir of Life" })}:</h3>
					<select id="item-selection" name="item-selection"
							style="display:inline-block;margin-top:5px;overflow-y:auto;width:100%;">
						${options}
					</select>
					<br/><hr/>
					${await getDoubleBrewFormContent({ actor, doubleBrewFeat, isArchetype })}
					<hr/>
				</div>
			</form>
		`;

		const buttons = [
			{
				action: "craft",
				label: LT.craft(),
				icon: "fas fa-hammer",
				callback: async (event, button, dialog) => {
					if (!actor) {
						ui.notifications.error(LT.notifActorNotfound());
						return;
					}
					const selectedUuid   = button.form.elements["item-selection"]?.value || "none";
					const dbSelectedUuid = button.form.elements["db-item-selection"]?.value || "none";

					const temporaryitem = await craftButton(actor, selectedUuid, dbSelectedUuid, itemType, { sendMsg: false });
					displayHealingBombDialog(actor, true, temporaryitem);
				}
			},
			{
				action: "back",
				label: LT.back(),
				icon: "fas fa-arrow-left",
				callback: () => qaDialog(actor)
			}
		];

		// Show dialog
		await qaOpenDialogV2({
			window: { title: LT.quickAlchemy() },
			classes: ["quick-alchemy-dialog"],
			content,
			buttons,
			default: "craft",
			render: (_event, dialog) => {
				try {
					// keep sizing consistent with the other branch
					if (typeof qaClampDialog === "function") qaClampDialog(dialog, 720);

					const host = dialog?.element;
					const root = host?.shadowRoot ?? host;
					if (!host || !root) return;

					// prevent inner wrapper from stretching beyond dialog
					const wrap = root.querySelector(".qa-wrapper");
					if (wrap) {
						wrap.style.maxWidth = "100%";
						wrap.style.width = "100%";
						wrap.style.margin = "0";
						wrap.style.boxSizing = "border-box";
					}

					// button sizing
					const craftBtn = root.querySelector('button[data-action="craft"]');
					const backBtn  = root.querySelector('button[data-action="back"]');
					if (craftBtn) {
						craftBtn.style.width = "100px";
						craftBtn.style.height = "40px";
						craftBtn.style.fontSize = "14px";
					}
					if (backBtn) {
						backBtn.style.width = "50px";
						backBtn.style.height = "40px";
						backBtn.style.fontSize = "14px";
					}
				} catch (err) {
					debugLog(3, `displayCraftingDialog() | heal-bomb render failed: ${err?.message ?? err}`);
				}
			}
		});
		
	} else { // food / consumable / weapon
		// Keep a handle for helpers that expect it
		window.qaCurrentActorForQA = actor;

		// Pull possible entries
		const { filteredEntries } = await processFilteredFormulasWithProgress(actor, itemType);
		debugLog(`displayCraftingDialog() | filteredEntries:`, filteredEntries);

		// Map for fast uuid -> entry lookup
		const entryMap = new Map(filteredEntries.map(e => [e.uuid, e]));

		// Build the <option>s
		const options = filteredEntries
			.map(e => `<option value="${e.uuid}">${e.name}</option>`)
			.join("");

		// Search filter: show the box only when enabled and the list is long enough.
		// Match data is name + traits, lowercased, for substring filtering.
		const qaSearchEnabled = getSetting("searchableQuickAlchemy", true) && filteredEntries.length > 5;
		const searchData = filteredEntries.map(e => {
			const tr =
				e?.system?.traits?.value ??
				e?.traits?.value ??
				e?.traits ??
				e?._source?.system?.traits?.value ??
				[];
			const traits = Array.isArray(tr) ? tr : [];
			return { uuid: e.uuid, name: e.name, match: `${e.name} ${traits.join(" ")}`.toLowerCase() };
		});

		// Initial title + description (prefer the entry's baked text)
		let initialTitle = "";
		let initialDesc = "";

		if (showDesc && filteredEntries.length) {
			const firstUuid = filteredEntries[0].uuid;
			const first = entryMap.get(firstUuid);
			const name = first?.name ?? "";
			initialTitle = `<div class="qa-desc-title" style="font-size:1.2em;font-weight:700;line-height:1.25;text-decoration:underline;text-underline-offset:2px;margin:0 0 .4em 0;display:block;">${foundry.utils.escapeHTML(name)}</div>`;

			let html = null;

			try {
				// Pull from our index
				const idx = game.settings.get("pf2e-alchemist-remaster-ducttape", "alchIndex") ?? {};
				const entry = idx.items?.[firstUuid] ?? null;

				const raw =
					entry?.description ??
					first?.system?.description?.value ?? // safety if something slipped through
					`<em>${LT.quickAlchemyNoDesc()} ${LT.quickAlchemyReopenSheet()}</em>`;

				html = await QA_TEXT_EDITOR.enrichHTML(raw, {
					async: true,
					secrets: game.user.isGM,
					rollData: {}, // index entries don’t have getRollData
				});
			} catch (e) {
				debugLog(3, `initial enrich failed: ${e?.message ?? e}`);
			}

			initialDesc = html ?? `<em>${LT.quickAlchemyNoDesc()}</em>`;
		}

		// Build dialog content (includes Double Brew for non-food)
		let content = `
			<form>
				${descStyle}
				<div class="qa-wrapper">
					<h3>${LT.quickAlchemySelectItemType({ itemtype: itemType })}:</h3>
					${qaSearchEnabled ? `<div class="qa-combobox" style="position:relative;width:100%;margin-top:5px;">
							<input type="text" id="qa-item-search" role="combobox" aria-autocomplete="list" aria-expanded="false" autocomplete="off" placeholder="${LT.quickAlchemySearchPlaceholder()}" value="${foundry.utils.escapeHTML(filteredEntries[0]?.name ?? "")}" style="width:100%;box-sizing:border-box;" />
							<input type="hidden" id="item-selection" name="item-selection" value="${filteredEntries[0]?.uuid ?? "none"}" />
							<ul id="qa-item-list" role="listbox" style="display:none;"></ul>
						</div>` : `<select id="item-selection" name="item-selection" style="display:inline-block;margin-top:5px;overflow-y:auto;width:100%;">
						${options}
					</select>`}
					<br/><br/>
					${showDesc ? `
						<hr/>
						<div id="qa-desc" class="editor-content"
							style="max-height:40vh;overflow:auto;padding:.5em;border:1px solid var(--color-border-light-primary);border-radius:6px;">
							${initialTitle}${initialDesc}
						</div>
					` : ""}
					<hr/>
					${itemType !== "food"
						? (await getDoubleBrewFormContent({ actor, doubleBrewFeat, isArchetype }))
						: ""
					}
					<hr/>
				</div>
			</form>
		`;

		// Buttons
		const buttons = [];
		if (itemType === "weapon") {
			buttons.push({
				action: "craftAttack",
				label: LT.craftAttack(),
				icon: "fas fa-bomb",
				callback: async (event, button, dialog) => {
					if (!actor) return ui.notifications.error(LT.notifActorNotfound());
					const target = game.user.targets.size > 0 ? [...game.user.targets][0] : null;
					if (!target) {
						ui.notifications.error(LT.notifPleaseTarget());
						displayCraftingDialog(actor, "weapon");
						return;
					}
					const selectedUuid	= button.form.elements["item-selection"]?.value || "none";
					const dbSelectedUuid = button.form.elements["db-item-selection"]?.value || "none";
					debugLog(`displayCraftingDialog() | selectedUuid: ${selectedUuid} | dbSelectedUuid: ${dbSelectedUuid}`);
					craftAttackButton(actor, selectedUuid, dbSelectedUuid, itemType);
				}
			});
		}
		buttons.push({
			action: "craft",
			label: LT.craft(),
			icon: "fas fa-hammer",
			callback: async (event, button, dialog) => {
				if (!actor) return ui.notifications.error(LT.notifActorNotfound());
				const selectedUuid	= button.form.elements["item-selection"]?.value || "none";
				const dbSelectedUuid = button.form.elements["db-item-selection"]?.value || "none";
				debugLog(`displayCraftingDialog() | selectedUuid: ${selectedUuid} | dbSelectedUuid: ${dbSelectedUuid}`);
				craftButton(actor, selectedUuid, dbSelectedUuid, itemType);
			}
		});
		buttons.push({
			action: "back",
			label: LT.back(),
			icon: "fas fa-arrow-left",
			callback: () => qaDialog(actor)
		});

		// Open dialog and wire description updates (delegate on host)
		await qaOpenDialogV2({
			window: { title: LT.quickAlchemy() },
			classes: ["quick-alchemy-dialog"],
			content,
			buttons,
			default: "craft",
			render: (_event, dialog) => {
				try {
					if (typeof qaClampDialog === "function") qaClampDialog(dialog, 720);

					const host = dialog?.element;
					const root = host?.shadowRoot ?? host;
					if (!host || !root) return;

					// keep inner wrapper tight
					const wrap = root.querySelector(".qa-wrapper");
					if (wrap) {
						wrap.style.maxWidth = "100%";
						wrap.style.width = "100%";
						wrap.style.margin = "0";
						wrap.style.boxSizing = "border-box";
					}

					// resolve+render helper (entry → index → fallback)
					const renderDesc = async (uuid) => {
						if (!uuid) return;
						const descEl = root.querySelector("#qa-desc") || host.querySelector("#qa-desc");
						if (!descEl) return;

						// Avoid duplicate work
						if (descEl.dataset.uuid === uuid) return;
						descEl.dataset.uuid = uuid;

						// entry for name (comes from filteredEntries → entryMap)
						const entry = entryMap.get(uuid);
						const name  = entry?.name ?? "";

						// look up description from index
						let html = null;
						try {
							const idx = game.settings.get("pf2e-alchemist-remaster-ducttape", "alchIndex") ?? {};
							const ixEntry = idx.items?.[uuid] ?? null;

							const raw =
								ixEntry?.description ??
								`<em>${LT.quickAlchemyNoDesc()} ${LT.quickAlchemyReopenSheet()}</em>`;

							html = await QA_TEXT_EDITOR.enrichHTML(raw, {
								async: true,
								secrets: game.user.isGM,
								rollData: {}, // index entries won’t have getRollData
							});
						} catch (e) {
							debugLog(3, `renderDesc enrich failed: ${e?.message ?? e}`);
						}

						// title inline style
						const titleInline =
							"font-size:1.2em;font-weight:700;line-height:1.25;text-decoration:underline;" +
							"text-underline-offset:2px;margin:0 0 .4em 0;display:block;";

						descEl.innerHTML = `${showDesc ? `<div class="qa-desc-title" style="${titleInline}">${foundry.utils.escapeHTML(name)}</div>` : ""}${html || ""}`;
					};


					// Initial paint
					requestAnimationFrame(() => {
						const select = root.querySelector("#item-selection") || host.querySelector("#item-selection");
						if (select) renderDesc(select.value);
					});

					// Delegate change on host to survive re-renders
					if (host._qaDelegatedChange) host.removeEventListener("change", host._qaDelegatedChange);
					host._qaDelegatedChange = (ev) => {
						const t = ev.target;
						if (t && t.id === "item-selection") renderDesc(t.value);
					};
					host.addEventListener("change", host._qaDelegatedChange, { passive: true });

					// Combobox: type-to-filter dropdown that writes the chosen uuid to #item-selection
					if (qaSearchEnabled) {
						const input = root.querySelector("#qa-item-search") || host.querySelector("#qa-item-search");
						const hidden = root.querySelector("#item-selection") || host.querySelector("#item-selection");
						const listUl = root.querySelector("#qa-item-list") || host.querySelector("#qa-item-list");
						let current = [];		// currently shown subset
						let activeIndex = -1;	// highlighted row

						const closeList = () => { if (listUl) listUl.style.display = "none"; input?.setAttribute("aria-expanded", "false"); activeIndex = -1; };
						const highlight = (idx) => {
							const rows = listUl ? [...listUl.querySelectorAll("li[data-uuid]")] : [];
							if (!rows.length) return;
							activeIndex = (idx + rows.length) % rows.length;
							rows.forEach((li, i) => li.style.background = i === activeIndex ? "var(--color-hover-bg, rgba(127,127,127,.25))" : "");
							rows[activeIndex].scrollIntoView({ block: "nearest" });
						};
						const renderRows = (subset) => {
							current = subset;
							activeIndex = -1;
							if (!listUl) return;
							if (!subset.length) {
								listUl.innerHTML = `<li style="padding:4px 8px;opacity:.7;">${foundry.utils.escapeHTML(LT.quickAlchemyNoMatches())}</li>`;
								listUl.style.display = "block";
								return;
							}
							listUl.innerHTML = subset
								.map(d => `<li data-uuid="${d.uuid}" role="option" style="padding:4px 8px;cursor:pointer;">${foundry.utils.escapeHTML(d.name)}</li>`)
								.join("");
							listUl.style.display = "block";
							input?.setAttribute("aria-expanded", "true");
						};
						const filter = (query) => {
							const q = (query || "").trim().toLowerCase();
							renderRows(q ? searchData.filter(d => d.match.includes(q)) : searchData);
						};
						const choose = (d) => {
							if (!d || !hidden || !input) return;
							hidden.value = d.uuid;
							input.value = d.name;
							closeList();
							renderDesc(d.uuid);
						};

						if (input) {
							input.addEventListener("focus", () => { input.select(); filter(""); });
							input.addEventListener("input", (ev) => filter(ev.target.value));
							input.addEventListener("keydown", (ev) => {
								if (ev.key === "ArrowDown") { ev.preventDefault(); if (listUl?.style.display === "none") filter(input.value); highlight(activeIndex + 1); }
								else if (ev.key === "ArrowUp") { ev.preventDefault(); highlight(activeIndex - 1); }
								else if (ev.key === "Enter") { ev.preventDefault(); choose(current[activeIndex] ?? current[0]); }
								else if (ev.key === "Escape") { ev.preventDefault(); closeList(); }
							});
							input.addEventListener("blur", () => setTimeout(closeList, 120));
						}
						if (listUl) {
							// mousedown fires before the input's blur, so the click still registers
							listUl.addEventListener("mousedown", (ev) => {
								const li = ev.target.closest("li[data-uuid]");
								if (!li) return;
								ev.preventDefault();
								choose(searchData.find(d => d.uuid === li.dataset.uuid));
							});
						}
						requestAnimationFrame(() => input?.focus());
					}

					// button sizing
					const craftBtn  = root.querySelector('button[data-action="craft"]');
					const attackBtn = root.querySelector('button[data-action="craftAttack"]');
					const backBtn   = root.querySelector('button[data-action="back"]');
					if (craftBtn)  { craftBtn.style.width = "100px"; craftBtn.style.height = "40px"; craftBtn.style.fontSize = "14px"; }
					if (attackBtn) { attackBtn.style.height = "40px"; attackBtn.style.fontSize = "14px"; }
					if (backBtn)   { backBtn.style.width = "50px"; backBtn.style.height = "40px"; backBtn.style.fontSize = "14px"; }
				} catch (err) {
					debugLog(3, `displayCraftingDialog() | render (v13) failed: ${err?.message ?? err}`);
				}
			}
		});
	}

}

//	Function to display Quick Alchemy Dialog
export async function qaDialog(actor) {
	window.qaCurrentActorForQA = actor;
	const vialCount = getVersatileVialCount(actor);
	debugLog(`qaDialog() | Versatile Vial count for ${actor.name}: ${vialCount}`);

	// Qualification + which Quick Alchemy options this actor gets (research-field Quick Vial, bombs, etc.)
	const { isArchetype, canQuickVial, canCraftWeapons } = qualifiesForQA(actor);

	let content = "";
	const buttons = [];

	//	First we will check how many versatile vials actor has,
	//	if they have none we will prompt them to search for 10
	//	minutes, unless they are archetype. 
	if (vialCount < 1) { //	If vial count is less than 1
		content += `<p>${LT.quickAlchemyNoVv()}</p>`;
		if (!isArchetype) content += `${LT.quickAlchemy10Min()}<br/><br/>`;

		// Buttons
		buttons.push({
			action: "ok",
			label: LT.ok(),
			icon: "fas fa-check",
			callback: () => { } // just closes
		});
		// Quick Vial not available when Munitions Machinist is the only Quick Alchemy source
		if (canQuickVial) {
			buttons.push({
				action: "vial",
				label: LT.quickVial(),
				icon: "fas fa-vial",
				callback: () => displayCraftingDialog(actor, 'vial')
			});
		}

		// Add Healing Bomb button if actor has feat
		if (hasFeat(actor, "healing-bomb")){
			buttons.push({
				action: "healing-bomb",
				label: LT.healingBomb(),
				icon: "fas fa-hospital",
				callback: () => displayHealingBombDialog(actor)
			});
		}
		
		// Unstable Concoction feat button
		try {
			if (hasFeat(actor, "unstable-concoction")) {
				buttons.push({
					action: "unstable-concoction",
					label: LT.unstableConcoctionBtn(),
					icon: "fas fa-flask",
					callback: (_ev, _btn, dialog) => {
						try { dialog?.close?.(); } catch {}
						displayUnstableConcoctionDialog(actor);
					}
				});
			}
		} catch (e) {
			debugLog(3, `qaDialog() | unstable-concoction button failed: ${e?.message ?? e}`);
		}
		
		// Help Button
		if (getSetting("showQuickAlchemyHelp")){
			buttons.push({
				action: "help",
				label: ``,
				icon: "fas fa-book-open",
				callback: async () => {
					const uuid = "Compendium.pf2e-alchemist-remaster-ducttape.alchemist-duct-tape-journal.JournalEntry.wrCXMx4U8bqUaG51";
					const journal = await fromUuid(uuid);
					if (journal?.sheet) journal.sheet.render(true);
					else ui.notifications.warn("Journal entry not found.");
				}
			});
		}
	} else {
		content += `<p>${LT.quickAlchemyPromptType()}</p>`;

		// Weapon (bombs) hidden for actors whose Quick Alchemy makes no bombs (Firework Technician)
		if (canCraftWeapons) {
			buttons.push({
				action: "weapon",
				label: LT.weapon(),
				icon: "fas fa-bomb",
				callback: () => displayCraftingDialog(actor, 'weapon')
			});
		}
		buttons.push({
			action: "consumable",
			label: LT.consumable(),
			icon: "fas fa-flask",
			callback: () => displayCraftingDialog(actor, 'consumable')
		});
		// Quick Vial not available when Munitions Machinist is the only Quick Alchemy source
		if (canQuickVial) {
			buttons.push({
				action: "vial",
				label: LT.quickVial(),
				icon: "fas fa-vial",
				callback: () => displayCraftingDialog(actor, 'vial')
			});
		}
		// Add Healing Bomb button if actor has feat
		if (hasFeat(actor, "healing-bomb")){
			buttons.push({
				action: "healing-bomb",
				label: LT.healingBomb(),
				icon: "fas fa-hospital",
				callback: () => displayHealingBombDialog(actor)
			});
		}
		// Unstable Concoction feat button
		try {
			if (hasFeat(actor, "unstable-concoction")) {
				buttons.push({
					action: "unstable-concoction",
					label: LT.unstableConcoctionBtn(),
					icon: "fas fa-flask",
					callback: (_ev, _btn, dialog) => {
						try { dialog?.close?.(); } catch {}
						displayUnstableConcoctionDialog(actor);
					}
				});
			}
		} catch (e) {
			debugLog(3, `qaDialog() | unstable-concoction button failed: ${e?.message ?? e}`);
		}
		// Help Button
		if (getSetting("showQuickAlchemyHelp")){
			buttons.push({
				action: "help",
				label: ``,
				icon: "fas fa-book-open",
				callback: async () => {
					const uuid = "Compendium.pf2e-alchemist-remaster-ducttape.alchemist-duct-tape-journal.JournalEntry.wrCXMx4U8bqUaG51";
					const journal = await fromUuid(uuid);
					if (journal?.sheet) journal.sheet.render(true);
					else ui.notifications.warn("Journal entry not found.");
				}
			});
		}
	}

	new foundry.applications.api.DialogV2({
		window: { title: LT.quickAlchemyPromptItemType() },
		content,
		buttons,
		classes: ["quick-alchemy-dialog"],
		default: buttons.some(b => b.action === "vial") ? "vial" : buttons[0]?.action,
		render: (app, html) => {
			const link = html[0].querySelector("#qa-help-link");
			if (!link) return;

			link.addEventListener("click", async () => {
				const uuid = "Compendium.pf2e-alchemist-remaster-ducttape.alchemist-duct-tape-journal.JournalEntry.wrCXMx4U8bqUaG51";
				const journal = await fromUuid(uuid);
				if (journal?.sheet) journal.sheet.render(true);
				else ui.notifications.warn("Journal entry not found from UUID.");
			});
		}

	}).render(true);
}

//	Main crafting function
export async function qaCraftAttack() {

	// Check if a token is selected, if not default to game.user.character
	// If both do not exist display message to select token
	let actor;
	const token = canvas.tokens.controlled[0];
	if (token) {
		actor = token.actor;
	} else {
		// No token selected, fallback to the user's selected character
		actor = game.user.character;
	}
	if (!actor) {
		// Neither a token nor a selected character exists
		ui.notifications.error(LT.notifSelectTokenFirst());
		return;
	}
	window.qaCurrentActorForQA = actor;
	//	Check for Wandering Chef dedication
	if (hasFeat(actor, "wandering-chef-dedication")) {
		debugLog(1,`${actor.name} has Wandering Chef Dedication — skipping to food crafting dialog.`);
		return displayCraftingDialog(actor, "food");
	}
	
	//	Make sure selected token is an alchemist or has archetype
	const alchemistCheck = qualifiesForQA(actor);
	if (!alchemistCheck.qualifies) {
		debugLog(`qaCraftAttack() | Selected Character ( ${actor.name} ) is not an Alchemist - Ignoring`);
		ui.notifications.warn(LT.notifSelectAlchemist());
		return;
	}

	// Delete any items with "infused" tag and 0 qty
	await clearInfused(actor);

	qaDialog(actor);

}

/* v14 Compatibility: Inject close button into PF2e strike popout ============
	In v14 the PF2e system's strike popout no longer renders a close button.
	This hook detects any application window whose title contains "(*Temporary)"
	(all items crafted by this module use that suffix) and injects an X button
	if none is present.
============================================================================ */
function injectARDTCloseButton(app, html) {
	try {
		debugLog(`injectARDTCloseButton() | game.release.generation = ${game.release.generation}`);

		// Only needed for Foundry v14+; v13 renders a close button natively
		if (game.release.generation < 14) return;

		// Normalise to an HTMLElement (ApplicationV1 passes jQuery, V2 passes Element)
		const root = html instanceof HTMLElement ? html : (html instanceof jQuery ? html[0] : null);
		if (!root) return;

		// Only target windows for ARDT temporary items
		const titleEl = root.querySelector(".window-title");
		debugLog(`injectARDTCloseButton() | window title = "${titleEl?.textContent?.trim()}"`);
		if (!titleEl?.textContent?.includes("(*Temporary)")) return;
		debugLog("injectARDTCloseButton() | (*Temporary) window detected");

		const header = root.querySelector(".window-header");
		if (!header) return;

		// Bail if a close button is already present
		if (header.querySelector('button[data-action="close"], .header-button.close, button.close, a.ardt-close')) return;

		debugLog("injectARDTCloseButton() | Injecting close button into PF2e strike popout (v14 compat)");

		const closeLink = document.createElement("a");
		closeLink.className = "ardt-close";
		closeLink.innerHTML = 'Close <i class="fa-solid fa-x"></i>';
		closeLink.style.cssText = "margin-left: auto; cursor: pointer; font-size: 0.85em; padding: 0 4px;";
		closeLink.addEventListener("click", (e) => {
			e.preventDefault();
			app.close();
		});
		header.appendChild(closeLink);
	} catch (e) {
		debugLog(2, "injectARDTCloseButton() | Failed to inject close button:", e);
	}
}

// v13: generic ApplicationV1 hook (also fires in some v14 legacy apps)
Hooks.on("renderApplication", injectARDTCloseButton);
// v14: PF2e uses AttackPopout as the class name (confirmed from Foundry render log)
Hooks.on("renderAttackPopout", injectARDTCloseButton);