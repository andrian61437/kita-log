import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { t } from '../styles/designSystem';
import { getUserInitials, isValidAvatarColor } from '../utils/profileUtils';

const UserAvatar = ({
  photoUri = null,
  color = t.colors.primary,
  username = '',
  email = '',
  size = 40,
  style,
}) => {
  const safeColor = isValidAvatarColor(color) ? color : t.colors.primary;
  const initials = getUserInitials(username, email);
  const radius = size / 2;
  const fontSize = Math.max(12, Math.round(size * 0.38));

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: safeColor,
        },
        style,
      ]}
    >
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={{ width: size, height: size, borderRadius: radius }}
          resizeMode="cover"
        />
      ) : (
        <Text style={[styles.initials, { fontSize }]}>{initials}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  initials: {
    fontFamily: t.typography.heading,
    fontWeight: '800',
    color: t.colors.white,
  },
});

export default UserAvatar;
