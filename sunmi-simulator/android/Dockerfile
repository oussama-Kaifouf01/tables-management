FROM budtmo/docker-android:emulator_11.0

USER root
COPY no-kvm-entrypoint.sh /opt/no-kvm-entrypoint.sh
RUN sed -i 's/\r$//' /opt/no-kvm-entrypoint.sh \
    && chmod 0755 /opt/no-kvm-entrypoint.sh \
    && chown 1300:1301 /opt/no-kvm-entrypoint.sh

USER 1300:1301
CMD ["/opt/no-kvm-entrypoint.sh"]
