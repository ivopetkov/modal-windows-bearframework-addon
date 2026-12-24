/*
 * Modal windows addon for Bear Framework
 * https://github.com/ivopetkov/modal-windows-bearframework-addon
 * Copyright (c) Ivo Petkov
 * Free to use under the MIT license.
 */

/* global clientPackages */

var ivoPetkov = ivoPetkov || {};
ivoPetkov.bearFrameworkAddons = ivoPetkov.bearFrameworkAddons || {};
ivoPetkov.bearFrameworkAddons.modalWindows = ivoPetkov.bearFrameworkAddons.modalWindows || (function () {

    var globalHTMLAdded = false;
    var contentCache = {};

    var openCloseAnimationTime = 300;

    var containers = [];

    var closeButtonText = '';
    var errorText = '';
    var offlineText = '';
    var cancelText = '';

    var idCounter = 0;
    var idPrefix = 'mw-' + (new Date()).getTime().toString() + '-';
    var getID = function () {
        idCounter++;
        return idPrefix + idCounter;
    };

    var initialize = function (data) {
        closeButtonText = data[0];
        errorText = data[1];
        offlineText = data[2];
        cancelText = data[3];
        return this;
    };

    Promise = window.Promise || function (callback) {
        var thenCallbacks = [];
        var catchCallback = null;
        this.then = function (f) {
            thenCallbacks.push(f);
            return this;
        };
        this.catch = function (f) {
            if (catchCallback === null) {
                catchCallback = f;
            }
            return this;
        };
        var resolve = function () {
            for (var i in thenCallbacks) {
                thenCallbacks[i].apply(null, arguments);
            }
        };
        var reject = function () {
            if (catchCallback !== null) {
                catchCallback.apply(null, arguments);
            }
        };
        window.setTimeout(function () {
            callback(resolve, reject);
        }, 16);
    };

    // UTILITIES

    var setWindowVisibility = function (windowContainer, visible) {
        if (visible) {
            windowContainer.setAttribute('data-mw-visible', '1');
        } else {
            windowContainer.setAttribute('data-mw-visible', '0');
        }
        updateWindowInertAttribute(windowContainer);
    };

    var updateWindowInertAttribute = function (windowContainer) {
        if (windowContainer.getAttribute('data-mw-visible') === "1" && windowContainer.getAttribute('data-mw-disabled') === null) {
            windowContainer.removeAttribute('inert');
        } else {
            windowContainer.setAttribute('inert', 'true');
        }
    };

    var setContainerVisibility = function (container, visible) {
        if (visible) {
            container.removeAttribute('inert');
        } else {
            container.setAttribute('inert', 'true');
        }
    };

    var removeContainerIfEmpty = function (container) {
        if (!document.contains(container)) {
            return true;
        }
        if (container.childNodes.length === 0) {
            var index = containers.indexOf(container);
            if (index !== -1) {
                containers.splice(index, 1);
            }
            container.parentNode.removeChild(container);
            return true;
        }
        return false;
    };

    var removeAllEmptyContainers = function () {
        for (var i = containers.length - 1; i >= 0; i--) {
            removeContainerIfEmpty(containers[i]);
        }
    };

    var getAllWindows = function () {
        var allWindows = [];
        for (var i = 0; i < containers.length; i++) {
            var container = containers[i];
            for (var j = 0; j < container.childNodes.length; j++) {
                allWindows.push(container.childNodes[j]);
            }
        }
        return allWindows;
    };

    var isVisibleWindow = function (windowContainer) {
        return windowContainer.parentNode.getAttribute('inert') === null && windowContainer.getAttribute('data-mw-visible') === "1";
    };

    var escapeText = (text) => {
        let div = document.createElement('div');
        div.innerText = text;
        return div.innerHTML;
    };

    var copyOptions = function (options) {
        return JSON.parse(JSON.stringify(options));
    };

    // WINDOW NAVIGATION

    var windowNavigation = null; // loaded after first showLightboxLoading
    var isNavigationGoBackAfterHideLoading = false;
    var isNavigationGoBackOnCloseCurrent = false;
    var isNavigationOpenNewWindow = false;

    var onWindowNavigationChange = function () {
        if (isNavigationGoBackAfterHideLoading) {
            return false;
        }
        if (isNavigationGoBackOnCloseCurrent) {
            return false;
        }
        if (isNavigationOpenNewWindow) {
            return false;
        }
        var windowID = windowNavigation.getData('ipmw');
        if (windowID !== null) {
            if (windowID === 'l') {

            } else {
                if (document.getElementById(windowID) !== null) {
                    closeAll({ backToWindowID: windowID });
                } else {
                    if (windowID.indexOf(idPrefix) === -1) {
                        closeAll();
                    }
                }
            }
        } else {
            closeAll();
        }
    };

    var addToWindowNavigation = function (id) {
        windowNavigation.open(null, null, null, { ipmw: id }, false);
    };

    var addLoadingToNavigation = function () {
        addToWindowNavigation('l');
    };

    var hideLoadingFromNavigation = function () {
        if (windowNavigation.getData('ipmw') !== 'l') {
            return Promise.resolve();
        }
        isNavigationGoBackAfterHideLoading = true;
        return new Promise(function (resolve, reject) {
            windowNavigation.goBack()
                .then(function () {
                    isNavigationGoBackAfterHideLoading = false;
                    resolve();
                });
        });
    };

    var updateWindowNavigationOnCloseWindow = function (windowContainer) {
        if (windowContainer.id === windowNavigation.getData('ipmw')) {
            isNavigationGoBackOnCloseCurrent = true;
            windowNavigation.goBack()
                .then(function () {
                    isNavigationGoBackOnCloseCurrent = false;
                });
        }
    };

    var addWindowToNavigation = function (windowContainer) {
        addToWindowNavigation(windowContainer.id);
    };

    // LIGHTBOX

    var lightboxContext = null;
    var lightboxStatus = null; // 1 - loading, 2 - empty (no loading)
    var lightboxLoadingStatusCounter = 0;

    var onBeforeEscKeyClose = function () {
        var allWindows = getAllWindows();
        if (allWindows.length > 0) {
            var lastWindow = allWindows[allWindows.length - 1];
            if (lightboxStatus === 1) { // loading
                openVersion++;
                hideLightboxLoading(lastWindow.mwCloseOnEscKey).then(function () {
                    setWindowVisibility(lastWindow, true);
                });
                return false; // cancel esc
            } else {
                if (lastWindow.getAttribute('data-mw-disabled') !== null) {
                    return false; // cancel esc
                }
                if (lastWindow.mwClose()) { // closeLightbox is called inside if needed
                    return false; // cancel esc
                }
            }
        } else {
            if (lightboxStatus !== null) {
                closeAll();
            }
        }
    };

    var showLightboxLoading = function (closeOnEscKey) { // show lightbox's loading screen
        lightboxLoadingStatusCounter++;
        return new Promise(function (resolve, reject) {
            if (lightboxStatus !== 1) { // not loading
                lightboxStatus = 1;
                var continueShow = function () {
                    clientPackages.get('lightbox', { timeout: 15 }).then(function (lightbox) { // its embeded
                        lightboxContext = lightbox.make({ showCloseButton: false, spacing: 0, closeOnEscKey: closeOnEscKey, onBeforeEscKeyClose: onBeforeEscKeyClose });
                        addLoadingToNavigation();
                        resolve();
                    });
                };
                if (windowNavigation === null) {
                    clientPackages.get('windowNavigation').then(function (wn) { // its embeded
                        windowNavigation = wn;
                        windowNavigation.addChangeHandler(onWindowNavigationChange);
                        continueShow();
                    });
                } else {
                    continueShow();
                }
            } else {
                resolve();
            }
        });
    };

    var hideLightboxLoading = function (closeOnEscKey) { // hide loading but show empty screen
        lightboxLoadingStatusCounter--;
        if (lightboxLoadingStatusCounter < 0) {
            lightboxLoadingStatusCounter = 0;
        }
        if (lightboxLoadingStatusCounter > 0) {
            return new Promise(function (resolve, reject) {
                resolve();
            });
        }
        if (lightboxStatus === 1) { // loading
            lightboxStatus = 2;
            return new Promise(function (resolve, reject) {
                hideLoadingFromNavigation().then(function () {
                    lightboxContext.open('', { showCloseButton: false, spacing: 0, closeOnEscKey: closeOnEscKey, onBeforeEscKeyClose: onBeforeEscKeyClose, resolveBeforeHTMLAdded: true })
                        .then(resolve)
                        .catch(reject);
                });
            });
        } else {
            return new Promise(function (resolve, reject) {
                resolve();
            });
        }
    };

    var closeLightbox = function () {
        if (lightboxContext !== null) {
            lightboxLoadingStatusCounter = 0;
            lightboxStatus = null;
            lightboxContext.close();
            lightboxContext = null;
        }
    };

    // WINDOWS

    var openVersion = 0;

    var removeWindow = function (windowContainer) {
        if (windowContainer !== null) {
            var onClose = null;
            if (windowContainer.mwOnClose !== null) {
                onClose = windowContainer.mwOnClose;
            }
            if (windowContainer.parentNode !== null) {
                windowContainer.parentNode.removeChild(windowContainer);
            }
            if (onClose !== null) {
                onClose();
            }
        }
    };

    var make = function () {
        var windowContainer = null;

        var open = function (name, data, options) {
            if (typeof data === 'undefined') {
                data = {};
            }
            if (typeof options === 'undefined') {
                options = {};
            }
            var onOpen = typeof options.onOpen !== 'undefined' ? options.onOpen : null;
            var onClose = typeof options.onClose !== 'undefined' ? options.onClose : null;
            var onFail = typeof options.onFail !== 'undefined' ? options.onFail : null;
            var closeOnEscKey = typeof options.closeOnEscKey !== 'undefined' ? options.closeOnEscKey : true;
            var showErrors = typeof options.showErrors !== 'undefined' ? options.showErrors : false;
            var timeout = typeof options.timeout !== 'undefined' ? options.timeout : 30;
            var title = typeof options.title !== 'undefined' ? options.title : null;
            var content = typeof options.content !== 'undefined' ? options.content : null;
            var width = typeof options.width !== 'undefined' ? options.width : null;
            var openInNewLayer = typeof options.openInNewLayer !== 'undefined' ? options.openInNewLayer : false;
            var returnPromise = typeof options.returnPromise !== 'undefined' ? options.returnPromise : false;

            if (windowContainer !== null) {
                if (returnPromise) {
                    return new Promise(function (resolve, reject) {
                        resolve(false);
                    });
                } else {
                    return false;
                }
            }

            openVersion++;
            var currentOpenVersion = openVersion;

            var layerIndex = 0;
            if (containers.length > 0) {
                layerIndex = containers.length - 1;
                if (openInNewLayer) {
                    layerIndex++;
                }
            }
            var currentContainer = containers[layerIndex] !== undefined ? containers[layerIndex] : null;
            var promiseResolve = null;
            var promiseReject = null;

            var otherWindows = currentContainer !== null ? currentContainer.childNodes : [];
            for (var i = 0; i < otherWindows.length; i++) {
                setWindowVisibility(otherWindows[i], false);
            }

            for (var i = 0; i < containers.length; i++) {
                if (i !== layerIndex) {
                    setContainerVisibility(containers[i], false);
                }
            }

            var handleError = function () {
                if (promiseReject !== null) {
                    promiseReject(true);
                }
                hideLoading().then(function () {
                    if (showErrors) {
                        var windowNavigator = window.navigator;
                        if (typeof windowNavigator.onLine !== "undefined" && windowNavigator.onLine) {
                            openError();
                        } else {
                            openOffline();
                        }
                    }
                    if (onFail !== null) {
                        try {
                            onFail();
                        } catch (e) {

                        }
                    }
                });
                if (currentContainer !== null) {
                    var previousWindow = currentContainer.lastChild;
                    if (previousWindow !== null) {
                        setWindowVisibility(previousWindow, true);
                    }
                }
            };

            var addGlobalHTML = function (onDone, onFail, globalHTML) {
                if (globalHTMLAdded) {
                    onDone();
                    return;
                }
                clientPackages.get('html5DOMDocument', { timeout: 15 }).then(function (html5DOMDocument) {
                    if (globalHTML === null) {
                        var element = document.head.querySelector('[type="ipmwg"]');
                        if (element !== null) {
                            globalHTML = element.getAttribute('data-content');
                        }
                    }
                    if (globalHTML !== null) {
                        html5DOMDocument.insert(globalHTML);
                        globalHTMLAdded = true;
                        onDone();
                    } else {
                        onFail();
                    }
                }).catch(handleError);
            };

            var cacheKey = name + '$' + JSON.stringify(data);

            var create = function (contentData, addToCache) {
                if (currentContainer === null) {
                    currentContainer = document.createElement('div');
                    currentContainer.setAttribute('class', 'ipmdlwndwsc');
                    document.body.appendChild(currentContainer);
                    containers.push(currentContainer);
                }
                windowContainer = document.createElement('div');
                windowContainer.setAttribute('id', getID());
                windowContainer.setAttribute('data-form-tooltip-container', 'true'); // needed by ivopetkov/form-bearframework-addon
                currentContainer.appendChild(windowContainer);
                var html = '';
                html += '<div data-modal-window-component="header">';
                html += '<div data-modal-window-component="header-title"></div>';
                html += '<div data-modal-window-component="header-buttons">';
                if (typeof contentData.headerButtons !== 'undefined') {
                    html += contentData.headerButtons.join('');
                }
                html += '<div data-modal-window-component="header-button-close" tabindex="0" role="button" title="' + closeButtonText + '"></div>';
                html += '</div>';
                html += '</div>';
                html += '<div data-modal-window-component="content"></div>';
                html5DOMDocument.insert('<div><div data-modal-window-component="window">' + html + '</div></div>', [windowContainer]);
                var windowElement = windowContainer.firstChild.firstChild;
                var titleElement = windowElement.querySelector('[data-modal-window-component="header-title"]');
                var closeButtonElement = windowElement.querySelector('[data-modal-window-component="header-button-close"]');
                var contentElement = windowElement.querySelector('[data-modal-window-component="content"]');
                closeButtonElement.addEventListener('click', close);
                closeButtonElement.addEventListener('keydown', function (e) {
                    if (e.keyCode === 13) {
                        close();
                    }
                });
                var widthToSet = null;
                if (width !== null) {
                    widthToSet = width;
                } else if (typeof contentData.width !== 'undefined') {
                    widthToSet = contentData.width;
                }
                if (widthToSet !== null) {
                    windowElement.style.width = widthToSet;
                }
                var titleToSet = null;
                if (title !== null) {
                    titleToSet = title;
                } else if (typeof contentData.title !== 'undefined') {
                    titleToSet = contentData.title;
                }
                if (titleToSet !== null) {
                    titleElement.innerHTML = escapeText(titleToSet).split("\n").join("<br>");
                }
                if (typeof contentData.content !== 'undefined') {
                    html5DOMDocument.insert(contentData.content, [contentElement]);
                }
                var forms = windowElement.querySelectorAll('form');
                for (var i = 0; i < forms.length; i++) {
                    var form = forms[i];
                    form.addEventListener('submitstart', disable); // todo fix for multiple
                    form.addEventListener('submitend', enable);
                }

                windowContainer.mwClose = close;
                windowContainer.mwCloseOnEscKey = closeOnEscKey;
                windowContainer.mwOnClose = onClose;

                if (addToCache && typeof contentData.cacheTTL !== 'undefined') {
                    contentCache[cacheKey] = [contentData, (new Date()).getTime() + contentData.cacheTTL * 1000];
                }

                isNavigationOpenNewWindow = true;
                addWindowToNavigation(windowContainer);

                window.setTimeout(function () {
                    setWindowVisibility(windowContainer, true);
                    isNavigationOpenNewWindow = false;
                }, 16);

                if (promiseResolve !== null) {
                    promiseResolve(true);
                }

                if (onOpen !== null) {
                    onOpen(windowContainer);
                }
            };

            var continueOpen1 = function (contentData) {
                showLightboxLoading(closeOnEscKey).then(function () {
                    if (typeof contentCache[cacheKey] !== 'undefined' && contentCache[cacheKey][1] > (new Date()).getTime()) {
                        addGlobalHTML(function () {
                            hideLightboxLoading(closeOnEscKey).then(function () {
                                if (openVersion !== currentOpenVersion || lightboxStatus !== 2) {
                                    return;
                                }
                                create(contentCache[cacheKey][0], false);
                            });
                        }, handleError, null); // there is preloaded global data or it's already added if there is cached content
                    } else {
                        var continueOpen3 = function () {
                            clientPackages.get('serverRequests', { timeout: 15 }).then(function (serverRequests) {
                                serverRequests.send('-modal-window-open', { i: name, d: JSON.stringify(contentData !== null ? {} : data), g: globalHTMLAdded ? 0 : 1 }, { timeout: timeout }).then(function (responseText) {
                                    hideLightboxLoading(closeOnEscKey).then(function () {
                                        if (openVersion !== currentOpenVersion || lightboxStatus !== 2) {
                                            return;
                                        }
                                        var result = JSON.parse(responseText);
                                        var continueOpen2 = function () {
                                            if (contentData !== null) {
                                                create(contentData, false);
                                            } else {
                                                if (typeof result.c !== 'undefined') {
                                                    create(result.c, true);
                                                } else {
                                                    handleError();
                                                }
                                            }
                                        };
                                        if (typeof result.g !== 'undefined') {
                                            addGlobalHTML(continueOpen2, handleError, result.g);
                                        } else {
                                            continueOpen2();
                                        }
                                    });
                                }).catch(handleError);
                            }).catch(handleError);
                        };
                        addGlobalHTML(continueOpen3, continueOpen3, null);
                    }
                });
            };
            if (content !== null) {
                showLightboxLoading(closeOnEscKey).then(function () {
                    var contentData = { content: content };
                    addGlobalHTML(function () {
                        hideLightboxLoading(closeOnEscKey).then(function () {
                            create(contentData, false);
                        });
                    }, function () {
                        hideLightboxLoading(closeOnEscKey).then(function () {
                            continueOpen1(contentData);
                        });
                    }, null);
                });
            } else {
                if (typeof contentCache[cacheKey] === 'undefined' && JSON.stringify(data) === '{}') {
                    var preloadedContentDataElement = document.head.querySelector('[type="ipmw"][data-name="' + name + '"]');
                    if (preloadedContentDataElement !== null) {
                        var contentCachedData = JSON.parse(preloadedContentDataElement.getAttribute('data-content'));
                        contentCache[cacheKey] = [contentCachedData, (new Date()).getTime() + contentCachedData.cacheTTL * 1000];
                    }
                }
                continueOpen1(null);
            }

            if (returnPromise) {
                return new Promise(function (resolve, reject) {
                    promiseResolve = resolve;
                    promiseReject = reject;
                });
            } else {
                return true;
            }
        };

        var close = function (options) { // return true if closed
            if (typeof options === "undefined") {
                options = {};
            }
            var returnPromise = typeof options.returnPromise !== "undefined" ? options.returnPromise : false;
            var expectOpen = typeof options.expectOpen !== "undefined" ? options.expectOpen : false;
            var expectShowLoading = typeof options.expectShowLoading !== "undefined" ? options.expectShowLoading : false;
            openVersion++;
            if (windowContainer !== null && containers.length > 0) {
                var isVisible = isVisibleWindow(windowContainer);
                var promiseResolve = null;
                var previousWindowContainer = windowContainer.previousSibling;
                windowContainer.setAttribute('data-mw-closed', '');
                if (isVisible) {
                    updateWindowNavigationOnCloseWindow(windowContainer);
                }
                var container = windowContainer.parentNode;
                var previousContainer = container.previousSibling !== null && container.previousSibling.classList.contains('ipmdlwndwsc') ? container.previousSibling : null;
                window.setTimeout(function () {
                    removeWindow(windowContainer);
                    if (removeContainerIfEmpty(container)) {
                        container = null;
                    }
                    if (promiseResolve !== null) {
                        promiseResolve(true);
                    }
                }, openCloseAnimationTime);
                if (container.childNodes.length - 1 === 0 && previousContainer !== null) {
                    setContainerVisibility(previousContainer, true);
                }
                if (!expectOpen && !expectShowLoading) {
                    if (previousWindowContainer !== null) {
                        setWindowVisibility(previousWindowContainer, true);
                    }
                    if (containers.length === 1 && containers[0].childNodes.length - 1 === 0) {
                        closeLightbox();
                    }
                }
                if (returnPromise) {
                    return new Promise(function (resolve, reject) {
                        promiseResolve = resolve;
                    });
                } else {
                    return true;
                }
            }
            if (returnPromise) {
                return new Promise(function (resolve, reject) {
                    resolve(false);
                });
            } else {
                return false;
            }
        };

        var enable = function () {
            if (windowContainer !== null) {
                windowContainer.removeAttribute('data-mw-disabled');
                updateWindowInertAttribute(windowContainer);
            }
        };

        var disable = function () {
            if (windowContainer !== null) {
                windowContainer.setAttribute('data-mw-disabled', '');
                updateWindowInertAttribute(windowContainer);
            }
        };

        return {
            'open': open,
            'close': close, // Available options: expectOpen, expectShowLoading and returnPromise
            'enable': enable,
            'disable': disable,
        };
    };

    var open = function (name, data, options) {
        if (typeof options === 'undefined') {
            options = {};
        }
        var window = make();
        window.open(name, data, options, 'd'); // default
        return {
            'close': function (options) { // Available options: expectOpen, expectShowLoading and returnPromise
                return window.close(options);
            },
            'enable': function () {
                window.enable();
            },
            'disable': function () {
                window.disable();
            }
        };
    };

    var openSystemWindow = async function (content, onOpen, onClose, onFail) {
        var options = {};
        options.content = content;
        options.width = '400px';
        options.onOpen = onOpen;
        if (typeof onClose !== 'undefined') {
            options.onClose = onClose;
        }
        var failed = false;
        options.onFail = function () { // temp while deciding how to load the global css effiently while offline
            failed = true;
            onFail();
        };
        options.closeOnEscKey = true;
        options.openInNewLayer = true;
        options.returnPromise = true;
        var window = make();
        await window.open('', {}, options);
        return {
            'close': function (options) { // Available options: expectOpen, expectShowLoading and returnPromise
                if (failed) {
                    return false;
                }
                return window.close(options);
            }
        };
    };

    var openMessage = function (message, onClose) {
        return openSystemWindow(
            '<div data-modal-window-component="content-message">' + escapeText(message).split("\n").join('<br>') + '</div><div data-modal-window-component="content-button-ok">OK</div>',
            function (windowContainer) {
                windowContainer.querySelector('[data-modal-window-component="content-button-ok"]').addEventListener('click', closeCurrent);
            },
            function () {
                if (typeof onClose === 'function') {
                    onClose();
                }
            },
            function () {
                alert(message);
                if (typeof onClose === 'function') {
                    onClose();
                }
            }
        );
    };

    var openConfirm = function (message, onOK, onCancel) {
        var isConfirmed = false;
        return openSystemWindow(
            '<div data-modal-window-component="content-message">' + escapeText(message).split("\n").join('<br>') + '</div><div data-modal-window-component="content-button-ok">OK</div><div data-modal-window-component="content-button-cancel">' + cancelText + '</div>',
            function (windowContainer) {
                windowContainer.querySelector('[data-modal-window-component="content-button-ok"]').addEventListener('click', function () {
                    if (typeof onOK === 'function') {
                        onOK();
                    }
                    isConfirmed = true;
                    closeCurrent();
                });
                windowContainer.querySelector('[data-modal-window-component="content-button-cancel"]').addEventListener('click', closeCurrent);
            },
            function () {
                if (!isConfirmed && typeof onCancel === 'function') {
                    onCancel();
                }
            },
            function () {
                if (confirm(message)) {
                    if (typeof onOK === 'function') {
                        onOK();
                    }
                } else {
                    if (typeof onCancel === 'function') {
                        onCancel();
                    }
                }
            },
        );
    };

    var openInput = function (message, onInput, onCancel) {
        var hasInput = false;
        return openSystemWindow(
            '<div data-modal-window-component="content-message">' + escapeText(message).split("\n").join('<br>') + '</div><input data-modal-window-component="content-input" type="text"><div data-modal-window-component="content-button-ok">OK</div>',
            function (windowContainer) {
                windowContainer.querySelector('[data-modal-window-component="content-button-ok"]').addEventListener('click', function () {
                    if (typeof onInput === 'function') {
                        hasInput = true;
                        onInput(windowContainer.querySelector('[data-modal-window-component="content-input"]').value);
                    }
                    closeCurrent();
                });
            },
            function () {
                if (!hasInput && typeof onCancel === 'function') {
                    onCancel();
                }
            },
            function () {
                var value = prompt(message);
                if (value !== null) {
                    if (typeof onInput === 'function') {
                        onInput(value);
                    }
                } else {
                    if (typeof onCancel === 'function') {
                        onCancel();
                    }
                }
            },
        );
    };

    var openError = async function (message) {
        if (typeof message === "undefined") {
            message = errorText;
        }
        return await openMessage(message);
    };

    var openOffline = async function (message) {
        if (typeof message === "undefined") {
            message = offlineText;
        }
        return await openMessage(message);
    };

    var closeAll = function (options) { // Available options: expectOpen, expectShowLoading, backToWindowID
        if (typeof options === "undefined") {
            options = {};
        }
        var backToWindowID = typeof options.backToWindowID !== 'undefined' ? options.backToWindowID : null;
        var hasBackToWindow = backToWindowID !== null;
        return new Promise(function (resolve, reject) {
            if (containers !== null && containers.length > 0) {
                var windowToShow = null;
                var windowToClose = null;
                var windowsToRemove = [];
                var backToWindowFound = false;
                var allWindows = getAllWindows();
                for (var otherWindow of allWindows) {
                    if (hasBackToWindow) {
                        if (otherWindow.id === backToWindowID) {
                            windowToShow = otherWindow;
                            backToWindowFound = true;
                        } else if (backToWindowFound) {
                            if (isVisibleWindow(otherWindow)) {
                                windowToClose = otherWindow;
                            } else {
                                windowsToRemove.push(otherWindow);
                            }
                        }
                    } else {
                        if (isVisibleWindow(otherWindow)) {
                            windowToClose = otherWindow;
                        } else {
                            windowsToRemove.push(otherWindow);
                        }
                    }
                }
                if (windowsToRemove.length > 0) {
                    for (var i = 0; i < windowsToRemove.length; i++) {
                        removeWindow(windowsToRemove[i]);
                    }
                }
                removeAllEmptyContainers();
                var continueClose1 = () => {
                    if (windowToShow !== null) {
                        setWindowVisibility(windowToShow, true);
                        setContainerVisibility(windowToShow.parentNode, true);
                    }
                    resolve();
                };
                if (windowToClose !== null) {
                    var optionsCopy = copyOptions(options);
                    optionsCopy.returnPromise = true;
                    windowToClose.mwClose(optionsCopy)
                        .then(continueClose1)
                        .catch(reject);
                } else {
                    continueClose1();
                }
            } else {
                openVersion++;
                hideLoading()
                    .then(resolve)
                    .catch(reject);
            }
        });
    };

    var closeCurrent = function (options) { // Available options: expectOpen and expectShowLoading
        if (typeof options === "undefined") {
            options = {};
        }
        return new Promise(function (resolve, reject) {
            if (containers.length > 0) {
                var allWindows = getAllWindows();
                if (allWindows.length > 0) {
                    var lastWindow = allWindows[allWindows.length - 1];
                    var optionsCopy = copyOptions(options);
                    optionsCopy.returnPromise = true;
                    lastWindow.mwClose(optionsCopy)
                        .then(resolve)
                        .catch(reject);
                    return;
                }
            }
            resolve();
        });
    };

    var hasOpened = function () {
        return lightboxContext !== null;
    };

    var showLoading = function (options) {
        if (typeof options === 'undefined') {
            options = {};
        }
        var closeOnEscKey = typeof options.closeOnEscKey !== 'undefined' ? options.closeOnEscKey : true;
        return new Promise(function (resolve, reject) {
            showLightboxLoading(closeOnEscKey)
                .then(resolve)
                .catch(reject);
        });
    };

    var hideLoading = function () {
        return new Promise(function (resolve, reject) {
            var closeOnEscKey = true;
            var allWindows = getAllWindows();
            if (allWindows.length > 0) {
                var lastWindow = allWindows[allWindows.length - 1];
                closeOnEscKey = lastWindow.mwCloseOnEscKey;
            }
            hideLightboxLoading(closeOnEscKey).then(function () {
                if (getAllWindows().length === 0) {
                    closeLightbox();
                }
                resolve();
            }).catch(reject);
        });
    };

    return {
        'initialize': initialize,
        'open': open,
        'openMessage': openMessage,
        'openConfirm': openConfirm,
        'openInput': openInput,
        'openError': openError,
        'openOffline': openOffline,
        'closeAll': closeAll,
        'closeCurrent': closeCurrent,
        'showLoading': showLoading,
        'hideLoading': hideLoading,
        'hasOpened': hasOpened
    };
}());

