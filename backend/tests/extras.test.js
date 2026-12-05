import crypto from 'crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-api-key';
process.env.CLOUDINARY_API_SECRET = 'test-api-secret';

import app from '../src/app.js';
import { createCloudinaryUploadSignature } from '../src/utils/cloudinary.js';
import {
  broadcastSchoolNotification,
  listMyNotifications,
  toggleFeedPostLike,
} from '../src/modules/notifications/notifications.service.js';
import { editMyProfile, editStudentPhoto } from '../src/modules/profiles/profiles.service.js';
import { addRouteStop, getStudentTransport, registerBusRoute } from '../src/modules/transport/transport.service.js';

describe('Cloudinary, MongoDB Notifications/Feed, Profiles & Bus Transport', () => {
  it('generates valid SHA-1 Cloudinary signed upload params', () => {
    const res = createCloudinaryUploadSignature({
      schoolId: 3,
      folder: 'avatars',
      timestamp: 1700000000,
    });

    const expectedSig = crypto
      .createHash('sha1')
      .update('folder=chh-sms/school-3/avatars&timestamp=1700000000test-api-secret')
      .digest('hex');

    assert.equal(res.signature, expectedSig);
    assert.equal(res.folder, 'chh-sms/school-3/avatars');
    assert.throws(
      () => createCloudinaryUploadSignature({ schoolId: 3, folder: 'invalid-folder' }),
      { statusCode: 400 }
    );
  });

  it('returns 503 for notifications when MongoDB is disconnected and broadcasts cleanly when ready', async () => {
    await assert.rejects(
      () =>
        listMyNotifications(
          { schoolId: 1, userId: 5 },
          { isMongoReady: () => false }
        ),
      { statusCode: 503 }
    );

    let insertedDocs = [];
    const res = await broadcastSchoolNotification(
      {
        schoolId: 1,
        title: '  Winter Break  ',
        body: '  School closed from Jan 1  ',
        targetRoles: ['parent'],
      },
      {
        isMongoReady: () => true,
        findSchoolUsersByRoles: async () => [10, 11],
        createNotificationsMany: async (docs) => {
          insertedDocs = docs;
        },
      }
    );

    assert.equal(res.sentCount, 2);
    assert.equal(insertedDocs[0].title, 'Winter Break');
  });

  it('toggles social feed post likes cleanly', async () => {
    const res = await toggleFeedPostLike(
      { schoolId: 1, postId: 'abc', userId: 10 },
      {
        isMongoReady: () => true,
        findPostById: async () => ({ _id: 'abc', likedByUserIds: [10] }),
        togglePostLike: async () => ({ _id: 'abc', likedByUserIds: [] }),
      }
    );

    assert.equal(res.liked, false);
    assert.equal(res.likesCount, 0);
  });

  it('updates profile bio and blocks unrelated parent from changing student photo', async () => {
    const updated = await editMyProfile(
      { userId: 5, name: '  Ramesh  ', bio: '  Physics Teacher  ' },
      { updateMyProfileById: async (args) => args }
    );
    assert.equal(updated.name, 'Ramesh');
    assert.equal(updated.bio, 'Physics Teacher');

    await assert.rejects(
      () =>
        editStudentPhoto(
          {
            schoolId: 1,
            studentId: 10,
            photoUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
            actorUserId: 99,
            actorRoles: ['parent'],
          },
          {
            findStudentWithActiveEnrollment: async () => ({ id: 10, user_id: null }),
            isUserParentOfStudent: async () => false,
          }
        ),
      { statusCode: 403 }
    );
  });

  it('normalizes bus route code, validates stop times, and protects student transport lookup', async () => {
    const route = await registerBusRoute(
      {
        schoolId: 1,
        routeName: '  North Sector  ',
        routeCode: ' r-01 ',
        vehicleNumber: ' br01ab1234 ',
      },
      { createBusRoute: async (args) => args }
    );
    assert.equal(route.routeCode, 'R-01');
    assert.equal(route.vehicleNumber, 'BR01AB1234');

    await assert.rejects(
      () =>
        addRouteStop({
          schoolId: 1,
          routeId: 1,
          stopName: 'Main Gate',
          stopOrder: 1,
          pickupTime: '08:00',
          dropTime: '07:30',
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        getStudentTransport(
          { schoolId: 1, studentId: 10, actorUserId: 99, actorRoles: ['parent'] },
          {
            findStudentWithActiveEnrollment: async () => ({ id: 10, user_id: 55 }),
            isUserParentOfStudent: async () => false,
          }
        ),
      { statusCode: 403 }
    );
  });
});

describe('HTTP Protection for Profiles, Notifications & Transport', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects unauthenticated requests with 401', async () => {
    const pRes = await fetch(`${baseUrl}/api/v1/profiles/me`);
    assert.equal(pRes.status, 401);

    const nRes = await fetch(`${baseUrl}/api/v1/schools/1/notifications`);
    assert.equal(nRes.status, 401);

    const tRes = await fetch(`${baseUrl}/api/v1/schools/1/transport/routes`);
    assert.equal(tRes.status, 401);
  });
});
