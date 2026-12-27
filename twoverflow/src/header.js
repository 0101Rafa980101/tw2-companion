/*!
 * ___overflow_name v___overflow_version
 * ___overflow_date
 * Modified version of TW2Overflow, by Relaxeaza: https://gitlab.com/relaxeaza/twoverflow
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU Affero General Public License, version 3, as
 * published by the Free Software Foundation. It is distributed WITHOUT ANY
 * WARRANTY. See the LICENCE file for more details.
 */

(function awaitInjector (window, main) {
    if (typeof window.injector === 'undefined') {
        setTimeout(() => awaitInjector(window, main), 250);
    } else {
        main(window);
    }
})(typeof unsafeWindow !== 'undefined' ? unsafeWindow : window, function (window, undefined) {

const injector = window.injector;
const define = window.define;
const require = window.require;
const angular = window.angular;

const $rootScope = injector.get('$rootScope');
const transferredSharedDataService = injector.get('transferredSharedDataService');
const modelDataService = injector.get('modelDataService');
const socketService = injector.get('socketService');
const routeProvider = injector.get('routeProvider');
const eventTypeProvider = injector.get('eventTypeProvider');
const windowDisplayService = injector.get('windowDisplayService');
const windowManagerService = injector.get('windowManagerService');
const angularHotkeys = injector.get('hotkeys');
const armyService = injector.get('armyService');
const villageService = injector.get('villageService');
const mapService = injector.get('mapService');
const $filter = injector.get('$filter');
const $timeout = injector.get('$timeout');
const storageService = injector.get('storageService');
const resourceService = injector.get('resourceService');
const buildingService = injector.get('buildingService');
const reportService = injector.get('reportService');
const villageInfoService = injector.get('villageInfoService');
const noop = function () {};
const hasOwn = Object.prototype.hasOwnProperty;
