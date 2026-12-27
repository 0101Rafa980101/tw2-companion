/**
 * Defense of a village seen by the spies of the player.
 */
define('two/scoutReports', [
    'helper/time'
], function (
    timeHelper
) {
    const REPORT_LIMIT = 5;
    const TIMEOUT = 15000;
    const SCOUTING = 'scouting';

    // the game doesn't answer the callback when the order is refused.
    const request = function (route, data) {
        return new Promise(function (resolve, reject) {
            const timer = setTimeout(() => reject('error_scout'), TIMEOUT);

            socketService.emit(route, data, function (response) {
                clearTimeout(timer);
                resolve(response || {});
            });
        });
    };

    const getUnits = function (units) {
        const result = {};
        let total = 0;

        for (const unit in units || {}) {
            const amount = parseInt(units[unit], 10) || 0;

            if (amount > 0) {
                result[unit] = amount;
                total += amount;
            }
        }

        return {
            units: result,
            total: total
        };
    };

    const scoutReports = {};

    /**
     * Newest troops and newest wall of the last reports: a mission of the
     * spies only sees one of them.
     *
     * @return {Promise} false without reports, or {units, unitsDate, away, wall, wallDate}
     */
    scoutReports.get = async function (villageId) {
        const details = await request(routeProvider.MAP_GET_VILLAGE_DETAILS, {
            my_village_id: modelDataService.getSelectedVillage().getId(),
            village_id: villageId,
            num_reports: REPORT_LIMIT
        });
        const seen = {};
        const reports = (details.scouting_reports || []).concat((details.last_reports || []).filter((report) => report.type === SCOUTING)).filter(function (report) {
            return !seen[report.id] && (seen[report.id] = true);
        }).sort((a, b) => b.time_created - a.time_created).slice(0, REPORT_LIMIT);
        const result = {};

        for (const report of reports) {
            if (result.units && result.wall !== undefined) {
                break;
            }

            const data = await request(routeProvider.REPORT_GET, {
                id: report.id
            });
            const scouting = data[data.type || SCOUTING] || {};
            const date = timeHelper.server2ClientTime(report.time_created);

            if (!result.units && scouting.defUnitsVillage) {
                result.units = getUnits(scouting.defUnitsVillage).units;
                result.away = getUnits(scouting.defUnitsAway).total;
                result.unitsDate = date;
            }

            if (result.wall === undefined && scouting.defBuildings && scouting.defBuildings.wall !== undefined) {
                result.wall = parseInt(scouting.defBuildings.wall, 10) || 0;
                result.wallDate = date;
            }
        }

        return result.units || result.wall !== undefined ? result : false;
    };

    return scoutReports;
});
