import { isPlainClick } from '../utils/events.js';

const focusable = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
/**
 * Runs a server-rendered `TopNavigation.StaticMenu` without React, like the React menu: the
 * trigger opens and closes it, Escape and choosing a link close it, and presses outside leave it
 * open; panels slide to nested ones and back, moving focus to the back button and then to the item
 * that opened the panel; each opening starts at the default panel. Without the behavior, it is a
 * native `popover="auto"` the trigger toggles.
 */ function createTopNavigationMenu(popup) {
    const ownerDocument = popup.ownerDocument;
    const triggers = [
        ...ownerDocument.querySelectorAll(`[popovertarget="${popup.id}"]`)
    ];
    const panels = [
        ...popup.querySelectorAll('[data-knolo-panel]')
    ];
    const defaultPanel = popup.dataset.knoloDefaultPanel ?? '';
    let opener = null;
    // The behavior closes it on Escape and keeps it open on presses outside, like the React menu.
    popup.popover = 'manual';
    function panelNamed(name) {
        return panels.find((panel)=>panel.dataset.knoloPanel === name);
    }
    function show(name) {
        for (const panel of panels){
            const current = panel.dataset.knoloPanel === name;
            panel.dataset.position = current ? 'current' : panel.dataset.knoloParent ? 'after' : 'before';
            panel.inert = !current;
        }
        return panelNamed(name);
    }
    function setOpenState(open) {
        for (const trigger of triggers){
            trigger.setAttribute('aria-expanded', String(open));
            trigger.toggleAttribute('data-popup-open', open);
        }
    }
    function open() {
        opener = null;
        show(defaultPanel);
        popup.showPopover();
        setOpenState(true);
        panelNamed(defaultPanel)?.querySelector(focusable)?.focus({
            preventScroll: true
        });
        ownerDocument.addEventListener('keydown', onKeyDown);
    }
    function close(returnFocus) {
        // Read before hiding, which moves focus out of the popup.
        const focusInside = popup.contains(ownerDocument.activeElement);
        popup.hidePopover();
        setOpenState(false);
        ownerDocument.removeEventListener('keydown', onKeyDown);
        if (returnFocus && focusInside) triggers[0]?.focus();
    }
    function onTriggerClick(event) {
        // The behavior opens and closes instead of the browser, to keep the menu's states.
        event.preventDefault();
        if (popup.matches(':popover-open')) close(false);
        else open();
    }
    function onKeyDown(event) {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        // Escape elsewhere on the page belongs to whatever has focus there, such as another overlay.
        const focused = ownerDocument.activeElement;
        if (!popup.contains(focused) && !triggers.some((trigger)=>trigger === focused)) return;
        event.preventDefault();
        close(true);
    }
    function onPopupClick(event) {
        if (!(event.target instanceof Element)) return;
        const panelTrigger = event.target.closest('[data-knolo-panel-trigger]');
        if (panelTrigger) {
            opener = panelTrigger;
            show(panelTrigger.dataset.knoloPanelTrigger ?? '')?.querySelector('[data-knolo-back]')?.focus({
                preventScroll: true
            });
            return;
        }
        const leaving = event.target.closest('[data-knolo-back]')?.closest('[data-knolo-panel]');
        const parent = leaving?.dataset.knoloParent;
        if (leaving && parent) {
            // Without an opener, the menu opened on this panel: focus the item that leads to it.
            const item = opener ?? show(parent)?.querySelector(`[data-knolo-panel-trigger="${leaving.dataset.knoloPanel}"]`);
            show(parent);
            item?.focus({
                preventScroll: true
            });
            return;
        }
        if (isPlainClick(event) && event.target.closest('a[href]')) close(false);
    }
    for (const trigger of triggers)trigger.addEventListener('click', onTriggerClick);
    popup.addEventListener('click', onPopupClick);
    return {
        destroy () {
            for (const trigger of triggers)trigger.removeEventListener('click', onTriggerClick);
            popup.removeEventListener('click', onPopupClick);
            if (popup.matches(':popover-open')) close(false);
            popup.popover = 'auto';
        }
    };
}

export { createTopNavigationMenu };
