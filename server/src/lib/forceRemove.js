import { db } from '../db.js';
import { notFound } from './errors.js';

const LABEL = {
    business: 'Business',
    assetType: 'Asset type',
    authority: 'Authority',
    vendor: 'Vendor',
    station: 'Station',
    employee: 'Employee',
};

/**
 * The hard delete an administrator asks for when a record is genuinely wrong
 * rather than merely retired.
 *
 * Ordinary deletion deactivates anything with dependents, because history is
 * usually worth more than a tidy list. This is the other case: a record entered
 * by mistake, or test data that should never have existed. Everything that
 * cannot exist without the record goes with it, in one transaction, so the
 * register is never left half-consistent.
 *
 * Optional references are cleared rather than followed — a repair can survive
 * without naming its vendor. Required ones cannot be cleared, so the rows that
 * carry them are removed. Deleting an asset cascades to its own activities,
 * movements and disposals through the schema.
 */
export async function forceRemove(model, id) {
    const existing = await db[model].findUnique({ where: { id } });
    if (!existing) throw notFound(LABEL[model] || 'Record');

    return db.$transaction(async (tx) => {
        const gone = {};
        const count = (key, result) => { if (result.count) gone[key] = (gone[key] || 0) + result.count; };

        if (model === 'vendor') {
            await tx.activity.updateMany({ where: { vendorId: id }, data: { vendorId: null } });
            count('assets', await tx.asset.deleteMany({ where: { vendorId: id } }));
        }

        if (model === 'station') {
            await tx.asset.updateMany({ where: { previousStationId: id }, data: { previousStationId: null } });
            count('movements', await tx.movement.deleteMany({
                where: { OR: [{ fromStationId: id }, { toStationId: id }] },
            }));
            count('assets', await tx.asset.deleteMany({ where: { currentStationId: id } }));
        }

        if (model === 'employee') {
            await tx.activity.updateMany({ where: { procureById: id }, data: { procureById: null } });
            await tx.movement.updateMany({ where: { toEmployeeId: id }, data: { toEmployeeId: null } });
            await tx.movement.updateMany({ where: { fromEmployeeId: id }, data: { fromEmployeeId: null } });
            // A portal account outlives the directory entry it was linked to.
            await tx.user.updateMany({ where: { employeeId: id }, data: { employeeId: null } });
            count('assets', await tx.asset.deleteMany({ where: { employeeId: id } }));
        }

        if (model === 'authority') {
            count('disposals', await tx.disposal.deleteMany({ where: { approvedById: id } }));
            count('movements', await tx.movement.deleteMany({ where: { approvedById: id } }));
            count('activities', await tx.activity.deleteMany({ where: { approvedById: id } }));
            count('assets', await tx.asset.deleteMany({ where: { approvedById: id } }));
        }

        if (model === 'assetType') {
            count('assets', await tx.asset.deleteMany({ where: { assetTypeId: id } }));
            await tx.codeSequence.deleteMany({ where: { assetTypeId: id } });
        }

        if (model === 'business') {
            // A company takes its sites and its signing officers with it, so gather
            // those first — assets and movements point at them, not only at the company.
            const stationIds = (await tx.station.findMany({ where: { businessId: id }, select: { id: true } }))
                .map((s) => s.id);
            const authorityIds = (await tx.authority.findMany({ where: { businessId: id }, select: { id: true } }))
                .map((a) => a.id);

            count('assets', await tx.asset.deleteMany({
                where: {
                    OR: [
                        { businessId: id },
                        { procureCompanyId: id },
                        { currentStationId: { in: stationIds } },
                        { approvedById: { in: authorityIds } },
                    ],
                },
            }));

            await tx.asset.updateMany({
                where: { previousStationId: { in: stationIds } },
                data: { previousStationId: null },
            });

            count('movements', await tx.movement.deleteMany({
                where: {
                    OR: [
                        { fromCompanyId: id }, { toCompanyId: id },
                        { fromStationId: { in: stationIds } }, { toStationId: { in: stationIds } },
                        { approvedById: { in: authorityIds } },
                    ],
                },
            }));
            count('activities', await tx.activity.deleteMany({ where: { approvedById: { in: authorityIds } } }));
            count('disposals', await tx.disposal.deleteMany({ where: { approvedById: { in: authorityIds } } }));

            count('stations', await tx.station.deleteMany({ where: { businessId: id } }));
            count('authorities', await tx.authority.deleteMany({ where: { businessId: id } }));
            await tx.codeSequence.deleteMany({ where: { businessId: id } });
        }

        await tx[model].delete({ where: { id } });

        return {
            action: 'DELETED',
            forced: true,
            label: existing.name || LABEL[model] || 'Record',
            removed: gone,
        };
    }, { timeout: 30000 });
}